import crypto from 'node:crypto';
import {
  boundingBox,
  computeBuildableEnvelope,
  polygonAreaMm2,
  validateDrawingGeometry,
} from '@orvexa/geometry-engine';
import { evaluateProjectRegulations } from '@orvexa/regulatory-engine';
import {
  convertProposalToFloorDrawings,
  createDefaultVastuProfile,
  evaluateVastuPreferences,
  generateDeterministicDesignProposals,
  type AiDesignProposal,
} from '@orvexa/design-contracts';
import type {
  DesignAlternativeRecord,
  Point2D,
  RoomDrawingObject,
} from '@orvexa/shared-types';
import { db } from '../../../infrastructure/database/local-store.ts';
import { AppError } from '../../../common/middleware/error.middleware.ts';
import { GeminiAiDesignProvider } from '../ai/gemini-provider.ts';

export async function runDesignGenerationPipeline(params: {
  projectId: string;
  mode: 'AI_WITH_VALIDATION' | 'DETERMINISTIC_PACKING';
  requestedCount: number;
  promptInstructions?: string;
  updateProgress?: (pct: number) => void;
}): Promise<{
  alternatives: DesignAlternativeRecord[];
  rejectedCount: number;
  rejectionReasons: string[];
}> {
  const state = db.read();
  const project = state.projects.find((p) => p.id === params.projectId);
  if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');

  const plot = state.plots[project.id];
  if (!plot || !plot.validation.isValid) {
    throw new AppError(400, 'VALID_PLOT_REQUIRED', 'Save a geometrically valid plot before generating designs.');
  }

  const requirements = state.requirements[project.id];
  if (!requirements) {
    throw new AppError(400, 'REQUIREMENTS_REQUIRED', 'Save building requirements before generating designs.');
  }

  const vastu = state.vastuProfiles[project.id] ?? createDefaultVastuProfile(project.id);
  params.updateProgress?.(20);

  // Step 1: Compute deterministic buildable envelope from regulatory rules (or schematic margin if unverified)
  const preCheck = evaluateProjectRegulations({
    projectId: project.id,
    state: project.state,
    localAuthority: project.localAuthority,
    buildingType: requirements.buildingType,
    plotVerticesMm: plot.verticesMm,
    boundarySides: plot.boundarySides,
    buildingFootprintMm: [],
    totalBuiltUpAreaMm2: 0,
    floorCount: requirements.totalFloors,
    buildingHeightMm: requirements.floors.reduce((s, f) => s + f.floorHeightMm, 0),
    rules: state.regulatoryRules,
  });

  // When verified rules are not yet approved, inset layout sizing by conservative schematic margins
  // (1500 mm road-facing, 1000 mm rear/sides) when plot size permits, while validation still reports UNVERIFIED_RULES
  let rawEnvelope =
    preCheck.buildableEnvelopeMm.length >= 3 ? preCheck.buildableEnvelopeMm : plot.verticesMm;
  if (!preCheck.hasVerifiedRules) {
    const plotBox = boundingBox(plot.verticesMm);
    if (plotBox.widthMm >= 6500 && plotBox.heightMm >= 7500) {
      const schematicOffsets = plot.verticesMm.map((_, i) => {
        const side = plot.boundarySides.find((s) => s.edgeIndex === i);
        return side?.isRoadFacing || i === 0 ? 1500 : 1000;
      });
      const schematicEnv = computeBuildableEnvelope(plot.verticesMm, schematicOffsets);
      if (!schematicEnv.isEnvelopeEmpty && schematicEnv.buildableEnvelopeMm.length >= 3) {
        const sBox = boundingBox(schematicEnv.buildableEnvelopeMm);
        if (sBox.widthMm >= 4000 && sBox.heightMm >= 4000) {
          rawEnvelope = schematicEnv.buildableEnvelopeMm;
        }
      }
    }
  }
  const envBox = boundingBox(rawEnvelope);
  if (envBox.widthMm < 3000 || envBox.heightMm < 3000) {
    throw new AppError(
      400,
      'BUILDABLE_ENVELOPE_TOO_SMALL',
      'The buildable envelope after setbacks is smaller than 3m x 3m and cannot fit residential rooms.',
    );
  }

  params.updateProgress?.(35);

  let proposals: AiDesignProposal[] = [];
  let source: 'GEMINI_AI' | 'DETERMINISTIC_SOLVER' = 'DETERMINISTIC_SOLVER';
  let aiModel: string | null = null;
  let aiLatencyMs = 0;

  if (params.mode === 'AI_WITH_VALIDATION') {
    const provider = new GeminiAiDesignProvider();
    const res = await provider.generateLayoutProposals({
      plot,
      requirements,
      vastu,
      envelopeWidthMm: envBox.widthMm,
      envelopeHeightMm: envBox.heightMm,
      requestedCount: params.requestedCount,
      promptInstructions: params.promptInstructions,
    });
    proposals = res.proposals;
    source = 'GEMINI_AI';
    aiModel = res.metadata.model;
    aiLatencyMs = res.metadata.latencyMs;
  } else {
    proposals = generateDeterministicDesignProposals(requirements, params.requestedCount);
  }

  params.updateProgress?.(65);

  const geomStart = Date.now();
  const validAlternatives: DesignAlternativeRecord[] = [];
  const rejectionReasons: string[] = [];

  for (const proposal of proposals) {
    const designId = crypto.randomUUID();
    const floorDrawings = convertProposalToFloorDrawings(
      project.id,
      designId,
      proposal,
      rawEnvelope,
      requirements,
      requirements.displayUnit,
    );

    const groundDoc = floorDrawings[0];
    const groundRooms = (groundDoc?.objects ?? []).filter(
      (o): o is RoomDrawingObject => o.type === 'room',
    );
    const allRooms = floorDrawings.flatMap((d) =>
      d.objects.filter((o): o is RoomDrawingObject => o.type === 'room'),
    );

    // Compute footprint bounding polygon from ground rooms
    const allRoomPts = groundRooms.flatMap((r) => r.polygon);
    const fpBox = boundingBox(allRoomPts);
    const footprintPoly: Point2D[] =
      allRoomPts.length >= 3
        ? [
            { x: fpBox.minX, y: fpBox.minY },
            { x: fpBox.maxX, y: fpBox.minY },
            { x: fpBox.maxX, y: fpBox.maxY },
            { x: fpBox.minX, y: fpBox.maxY },
          ]
        : [];

    // Deterministic geometry check
    const allWalls = floorDrawings.flatMap((d) =>
      d.objects.filter((o): o is Extract<typeof o, { type: 'wall' }> => o.type === 'wall'),
    );
    const geomValidation = validateDrawingGeometry(allWalls, allRooms, rawEnvelope);

    if (geomValidation.overlappingRoomPairs.length > 0) {
      rejectionReasons.push(`${proposal.title}: rejected due to overlapping rooms.`);
      continue;
    }

    const totalBuiltUpAreaMm2 = allRooms.reduce((sum, r) => sum + r.areaMm2, 0);
    const footprintAreaMm2 = Math.round(polygonAreaMm2(footprintPoly));
    const totalBuildingHeightMm = requirements.floors
      .slice(0, requirements.totalFloors)
      .reduce((s, f) => s + f.floorHeightMm, 0);

    const regValidation = evaluateProjectRegulations({
      projectId: project.id,
      designAlternativeId: designId,
      state: project.state,
      localAuthority: project.localAuthority,
      buildingType: requirements.buildingType,
      plotVerticesMm: plot.verticesMm,
      boundarySides: plot.boundarySides,
      buildingFootprintMm: footprintPoly,
      totalBuiltUpAreaMm2,
      floorCount: requirements.totalFloors,
      buildingHeightMm: totalBuildingHeightMm,
      rules: state.regulatoryRules,
    });

    if (regValidation.overallStatus === 'FAIL') {
      rejectionReasons.push(
        `${proposal.title}: rejected due to mandatory regulatory constraint failure (${regValidation.issues.map((i) => i.code).join(', ')}).`,
      );
      continue;
    }

    const vastuEval = evaluateVastuPreferences(vastu, plot, floorDrawings);
    const circulationAreaMm2 = allRooms
      .filter((r) => r.roomType === 'STAIRCASE' || r.roomType === 'BALCONY')
      .reduce((s, r) => s + r.areaMm2, 0);

    validAlternatives.push({
      id: designId,
      projectId: project.id,
      title: proposal.title,
      strategyLabel: proposal.strategyLabel,
      generationSource: source,
      aiModel,
      isSelected: false,
      floorDrawings,
      totalBuiltUpAreaMm2,
      footprintAreaMm2,
      spaceUtilizationPercent:
        footprintAreaMm2 > 0
          ? Math.min(100, Math.round((totalBuiltUpAreaMm2 / (footprintAreaMm2 * requirements.totalFloors)) * 1000) / 10)
          : 0,
      circulationRatioPercent:
        totalBuiltUpAreaMm2 > 0
          ? Math.round((circulationAreaMm2 / totalBuiltUpAreaMm2) * 1000) / 10
          : 0,
      staircaseZone: null,
      vastuEvaluation: vastuEval,
      validationSummary: regValidation,
      explanation: proposal.explanation,
      createdAt: new Date().toISOString(),
    });
  }

  // Rank candidates by Vastu score + space utilization
  validAlternatives.sort(
    (a, b) =>
      b.vastuEvaluation.scorePercent +
      b.spaceUtilizationPercent -
      (a.vastuEvaluation.scorePercent + a.spaceUtilizationPercent),
  );

  const geomDuration = Date.now() - geomStart;
  const now = new Date().toISOString();

  db.mutate((draft) => {
    draft.designs[project.id] = validAlternatives;
    draft.metrics.designGenerationRequests += 1;
    if (aiLatencyMs > 0) draft.metrics.aiTimingsMs.push(aiLatencyMs);
    draft.metrics.geometryTimingsMs.push(geomDuration);

    const p = draft.projects.find((x) => x.id === project.id);
    if (p && validAlternatives.length > 0) {
      p.status = 'DESIGN_GENERATED';
      p.updatedAt = now;
    }
    draft.projectRevisions.unshift({
      id: crypto.randomUUID(),
      projectId: project.id,
      summary: `Generated ${validAlternatives.length} validated design alternative(s) via ${source}`,
      actorUserId: project.createdByUserId,
      actorName: 'Design Engine',
      createdAt: now,
    });
  });

  params.updateProgress?.(95);

  return {
    alternatives: validAlternatives,
    rejectedCount: rejectionReasons.length,
    rejectionReasons,
  };
}
