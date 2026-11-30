import crypto from 'node:crypto';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { verifyImportProposalSchema } from '@orvexa/shared-schemas';
import {
  buildRectangularPlotVertices,
  roundMm,
  toMm,
  validatePlotGeometry,
} from '@orvexa/geometry-engine';
import { createDefaultLayers, parseAsciiDxf } from '@orvexa/drawing-core';
import type {
  BuildingRequirementsData,
  DrawingDocument,
  DrawingObject,
  DrawingSheetRecord,
  ExtractedProjectProposal,
  ExtractionInconsistency,
  ImportFileFormat,
  PlotData,
  ProjectImportRecord,
} from '@orvexa/shared-types';
import { db } from '../../infrastructure/database/local-store.ts';
import { privateStorage } from '../../infrastructure/storage/private-storage.ts';
import { type AuthenticatedRequest, requireAuth } from '../../common/middleware/auth.middleware.ts';
import { AppError, asyncHandler, validateBody } from '../../common/middleware/error.middleware.ts';
import { getAuthorizedProject } from '../projects/projects.routes.ts';
import { extractPdfArchitecturalData } from './pdf-extractor.ts';
import { extractImportWithGeminiMultimodal } from './gemini-import-extractor.ts';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

function detectFormat(fileName: string, mimeType: string): ImportFileFormat | null {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.pdf' || mimeType === 'application/pdf') return 'PDF';
  if (ext === '.dxf' || mimeType.includes('dxf')) return 'DXF';
  if (ext === '.dwg' || mimeType.includes('dwg')) return 'DWG';
  if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext) || mimeType.startsWith('image/')) {
    return 'IMAGE';
  }
  return null;
}

function emptyProposal(fileName: string): ExtractedProjectProposal {
  return {
    metadata: {
      clientName: '',
      siteLocation: '',
      projectCode: '',
      companyName: '',
      companyAddress: '',
      drawingTitle: fileName,
      drawingNumber: '1 OF 1',
      revisionCode: 'R0',
      issueDate: new Date().toISOString().slice(0, 10),
      drawnBy: '',
      scale: 'N.T.S',
      northDirection: null,
      roadSideDescription: '',
      statedSiteAreaSqFt: null,
      statedTotalBuiltUpSqFt: null,
      plotWidthMm: null,
      plotDepthMm: null,
      rawDimensionTokens: [],
      rawAnnotations: [],
    },
    floors: [
      {
        level: 0,
        label: 'Ground Floor',
        floorKind: 'GROUND',
        floorHeightMm: 3000,
        statedBuiltUpSqFt: null,
        hasLift: false,
        hasStaircase: true,
      },
    ],
    rooms: [],
    openingSchedule: [],
    liftWidthMm: null,
    liftLengthMm: null,
    columnMarks: [],
    notes: [],
  };
}

export const importsRouter = Router({ mergeParams: true });
importsRouter.use(requireAuth);

importsRouter.get('/', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const state = db.read();
  const sourceFiles = state.importedFiles
    .filter((f) => f.projectId === project.id)
    .map(({ storagePath: _omit, ...pub }) => pub);
  const imports = state.projectImports.filter((imp) => imp.projectId === project.id);
  return res.json({ success: true, data: { sourceFiles, imports } });
});

importsRouter.post('/upload', upload.single('file'), asyncHandler(async (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  if (!req.file) {
    throw new AppError(400, 'FILE_REQUIRED', 'Upload a DWG, DXF, PDF, or image file.');
  }

  const format = detectFormat(req.file.originalname, req.file.mimetype);
  if (!format) {
    throw new AppError(
      400,
      'UNSUPPORTED_IMPORT_FORMAT',
      'Only .dwg, .dxf, .pdf, .png, .jpg, and .webp architectural files are supported.',
    );
  }

  // Write immutable original file to private storage
  const stored = await privateStorage.writePrivateFile(
    path.join('imports', project.id),
    req.file.originalname,
    req.file.buffer,
  );

  const now = new Date().toISOString();
  const sourceFileId = crypto.randomUUID();
  const importId = crypto.randomUUID();

  let status: ProjectImportRecord['status'] = 'EXTRACTED_PENDING_VERIFICATION';
  let extractionMethod: ProjectImportRecord['extractionMethod'] = 'MANUAL_ENTRY';
  let extractedData = emptyProposal(req.file.originalname);
  let inconsistencies: ExtractionInconsistency[] = [];

  if (format === 'DWG') {
    status = 'DWG_AWAITING_CONVERTER';
    extractionMethod = 'MANUAL_ENTRY';
    inconsistencies = [
      {
        id: 'dwg-awaiting-converter',
        severity: 'INFO',
        code: 'DWG_AWAITING_EXTERNAL_CONVERTER',
        message: 'Native binary .dwg preserved as an immutable source record; ODA/LibreDWG converter is not configured on this runtime.',
        details: 'Export a companion ASCII .dxf or .pdf from AutoCAD to auto-extract entities, or enter/verify dimensions manually below.',
      },
    ];
  } else if (format === 'DXF') {
    const parsedDxf = parseAsciiDxf(req.file.buffer.toString('utf8'));
    extractionMethod = 'DXF_VECTOR_PARSER';
    extractedData = parsedDxf.proposal;
    inconsistencies = parsedDxf.inconsistencies;
  } else if (format === 'PDF') {
    try {
      const pdfRes = await extractPdfArchitecturalData(req.file.buffer, req.file.originalname);
      extractionMethod = 'PDF_TEXT_STREAM';
      extractedData = pdfRes.proposal;
      inconsistencies = pdfRes.inconsistencies;
    } catch (err) {
      inconsistencies = [
        {
          id: 'pdf-parse-fallback',
          severity: 'WARNING',
          code: 'PDF_STREAM_EXTRACTION_PARTIAL',
          message: err instanceof Error ? err.message : 'PDF text stream could not be extracted.',
          details: 'Original PDF is safely preserved; use AI Multimodal Assist or enter dimensions manually in the verification workbench.',
        },
      ];
    }
  } else if (format === 'IMAGE') {
    extractionMethod = 'MANUAL_ENTRY';
    inconsistencies = [
      {
        id: 'image-manual-or-ai',
        severity: 'INFO',
        code: 'RASTER_IMAGE_VERIFICATION_REQUIRED',
        message: 'Raster drawing image preserved. Run AI Multimodal Assist (when GEMINI_API_KEY is configured) or enter verified measurements manually.',
        details: 'No measurements are inferred from raw pixels without verification.',
      },
    ];
  }

  const sourceRecord = {
    id: sourceFileId,
    projectId: project.id,
    originalFileName: req.file.originalname,
    fileFormat: format,
    mimeType: req.file.mimetype || 'application/octet-stream',
    sizeBytes: stored.sizeBytes,
    sha256: stored.sha256,
    storagePath: stored.storagePath,
    isImmutable: true as const,
    uploadedByUserId: req.authUser!.id,
    uploadedByName: req.authUser!.fullName,
    uploadedAt: now,
  };

  const importRecord: ProjectImportRecord = {
    id: importId,
    projectId: project.id,
    sourceFileId,
    sourceFileName: req.file.originalname,
    fileFormat: format,
    status,
    extractionMethod,
    dimensionalAccuracyStatus: 'UNVERIFIED_IMPORT',
    extractedData,
    verifiedData: null,
    inconsistencies,
    verifiedByUserId: null,
    verifiedByName: null,
    verifiedAt: null,
    verificationNotes: '',
    convertedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  db.mutate((draft) => {
    draft.importedFiles.unshift(sourceRecord);
    draft.projectImports.unshift(importRecord);
    draft.projectRevisions.unshift({
      id: crypto.randomUUID(),
      projectId: project.id,
      summary: `Uploaded immutable ${format} source file "${req.file!.originalname}" (SHA-256 ${stored.sha256.slice(0, 12)})`,
      actorUserId: req.authUser!.id,
      actorName: req.authUser!.fullName,
      createdAt: now,
    });
  });

  const { storagePath: _omit, ...publicSource } = sourceRecord;
  return res.status(201).json({
    success: true,
    data: {
      sourceFile: publicSource,
      importRecord,
    },
  });
}));

importsRouter.get('/:importId/source', asyncHandler(async (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const state = db.read();
  const imp = state.projectImports.find(
    (x) => x.id === req.params.importId && x.projectId === project.id,
  );
  if (!imp) throw new AppError(404, 'IMPORT_NOT_FOUND', 'Import record not found.');

  const src = state.importedFiles.find((f) => f.id === imp.sourceFileId);
  if (!src) throw new AppError(404, 'SOURCE_FILE_NOT_FOUND', 'Immutable source file not found.');

  const intact = await privateStorage.verifyIntegrity(src.storagePath, src.sha256);
  if (!intact) {
    throw new AppError(500, 'IMMUTABLE_INTEGRITY_FAILED', 'Original file failed SHA-256 integrity verification.');
  }

  const buf = await privateStorage.readPrivateFile(src.storagePath);
  const inline = req.query.inline === '1' || req.query.inline === 'true';
  res.setHeader('Content-Type', src.mimeType);
  res.setHeader(
    'Content-Disposition',
    `${inline ? 'inline' : 'attachment'}; filename="${src.originalFileName}"`,
  );
  return res.send(buf);
}));

importsRouter.post('/:importId/ai-extract', asyncHandler(async (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const state = db.read();
  const imp = state.projectImports.find(
    (x) => x.id === req.params.importId && x.projectId === project.id,
  );
  if (!imp) throw new AppError(404, 'IMPORT_NOT_FOUND', 'Import record not found.');
  if (imp.fileFormat !== 'PDF' && imp.fileFormat !== 'IMAGE') {
    throw new AppError(400, 'AI_FORMAT_UNSUPPORTED', 'AI multimodal extraction supports PDF and image source drawings.');
  }

  const src = state.importedFiles.find((f) => f.id === imp.sourceFileId);
  if (!src) throw new AppError(404, 'SOURCE_FILE_NOT_FOUND', 'Source file not found.');

  const buf = await privateStorage.readPrivateFile(src.storagePath);
  const aiRes = await extractImportWithGeminiMultimodal({
    fileBuffer: buf,
    mimeType: src.mimeType,
    fileName: src.originalFileName,
  });

  const now = new Date().toISOString();
  const updated = db.mutate((draft) => {
    const target = draft.projectImports.find((x) => x.id === imp.id)!;
    target.extractedData = aiRes.proposal;
    target.extractionMethod = 'GEMINI_MULTIMODAL';
    target.status = 'EXTRACTED_PENDING_VERIFICATION';
    target.dimensionalAccuracyStatus = 'UNVERIFIED_IMPORT';
    target.updatedAt = now;
    return target;
  });

  return res.json({ success: true, data: updated });
}));

importsRouter.post(
  '/:importId/verify',
  validateBody(verifyImportProposalSchema),
  (req: AuthenticatedRequest, res) => {
    const project = getAuthorizedProject(req, String(req.params.id));
    const body = req.body as {
      verificationNotes: string;
      confirmDimensionalAccuracy: true;
      verifiedData: ExtractedProjectProposal;
    };

    const now = new Date().toISOString();
    const updated = db.mutate((draft) => {
      const target = draft.projectImports.find(
        (x) => x.id === req.params.importId && x.projectId === project.id,
      );
      if (!target) return null;

      // Recompute verification inconsistencies cleanly without altering entered values
      const inconsistencies: ExtractionInconsistency[] = [];
      const roomSumSqFt =
        Math.round(
          body.verifiedData.rooms.reduce((s, r) => s + (r.widthMm * r.depthMm) / 92_903.04, 0) * 100,
        ) / 100;
      const statedTotal = body.verifiedData.metadata.statedTotalBuiltUpSqFt;
      if (statedTotal && roomSumSqFt > 0 && Math.abs(statedTotal - roomSumSqFt) > 25) {
        inconsistencies.push({
          id: 'verified-total-area-delta',
          severity: 'WARNING',
          code: 'STATED_VS_ROOM_SUM_DELTA',
          message: `Verified stated built-up (${statedTotal} sq.ft) differs from verified room sum (${roomSumSqFt} sq.ft).`,
          details: 'Preserved transparently without silent edits; confirm wall thickness / circulation allowance.',
        });
      }

      target.verifiedData = body.verifiedData;
      target.verificationNotes = body.verificationNotes;
      target.inconsistencies = inconsistencies;
      target.dimensionalAccuracyStatus = 'DESIGNER_VERIFIED';
      target.status = 'VERIFIED';
      target.verifiedByUserId = req.authUser!.id;
      target.verifiedByName = req.authUser!.fullName;
      target.verifiedAt = now;
      target.updatedAt = now;

      draft.projectRevisions.unshift({
        id: crypto.randomUUID(),
        projectId: project.id,
        summary: `Designer verified imported drawing "${target.sourceFileName}" (${body.verifiedData.floors.length} floors, ${body.verifiedData.rooms.length} rooms)`,
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        createdAt: now,
      });

      return target;
    });

    if (!updated) throw new AppError(404, 'IMPORT_NOT_FOUND', 'Import record not found.');
    return res.json({ success: true, data: updated });
  },
);

importsRouter.post('/:importId/convert', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const state = db.read();
  const imp = state.projectImports.find(
    (x) => x.id === req.params.importId && x.projectId === project.id,
  );
  if (!imp) throw new AppError(404, 'IMPORT_NOT_FOUND', 'Import record not found.');

  if (imp.dimensionalAccuracyStatus !== 'DESIGNER_VERIFIED' || !imp.verifiedData) {
    throw new AppError(
      400,
      'IMPORT_VERIFICATION_REQUIRED',
      'Imported drawings cannot be converted to editable CAD models until a designer verifies all extracted dimensions, floors, and room labels.',
    );
  }

  const verified = imp.verifiedData;
  const now = new Date().toISOString();

  // 1. Build or update PlotData if plot dimensions or stated site area provided
  let createdPlot: PlotData | null = state.plots[project.id] ?? null;
  const plotW =
    verified.metadata.plotWidthMm ??
    (verified.metadata.statedSiteAreaSqFt
      ? roundMm(Math.sqrt(verified.metadata.statedSiteAreaSqFt * 92_903.04))
      : toMm(30, 'ft'));
  const plotD =
    verified.metadata.plotDepthMm ??
    (verified.metadata.statedSiteAreaSqFt
      ? roundMm((verified.metadata.statedSiteAreaSqFt * 92_903.04) / plotW)
      : toMm(40, 'ft'));

  const verts = buildRectangularPlotVertices(plotW, plotD);
  const sides: PlotData['boundarySides'] = [
    {
      id: 'imp-s0',
      edgeIndex: 0,
      label: verified.metadata.roadSideDescription || 'Front Road Side',
      classification: 'PUBLIC_ROAD',
      enteredLengthMm: plotW,
      computedLengthMm: plotW,
      isRoadFacing: true,
      road: {
        widthMm: toMm(30, 'ft'),
        displayWidth: 30,
        displayUnit: 'ft',
        direction: verified.metadata.northDirection ?? 'S',
        roadLevelOffsetMm: 0,
        hasStormwaterDrain: false,
        accessNotes: verified.metadata.roadSideDescription || 'Verified from imported drawing.',
      },
      neighbor: null,
    },
    {
      id: 'imp-s1',
      edgeIndex: 1,
      label: 'Right Side',
      classification: 'NEIGHBOR_BUILDING',
      enteredLengthMm: plotD,
      computedLengthMm: plotD,
      isRoadFacing: false,
      road: null,
      neighbor: null,
    },
    {
      id: 'imp-s2',
      edgeIndex: 2,
      label: 'Rear Side',
      classification: 'NEIGHBOR_BUILDING',
      enteredLengthMm: plotW,
      computedLengthMm: plotW,
      isRoadFacing: false,
      road: null,
      neighbor: null,
    },
    {
      id: 'imp-s3',
      edgeIndex: 3,
      label: 'Left Side',
      classification: 'NEIGHBOR_BUILDING',
      enteredLengthMm: plotD,
      computedLengthMm: plotD,
      isRoadFacing: false,
      road: null,
      neighbor: null,
    },
  ];

  createdPlot = {
    id: `plot-${project.id}`,
    projectId: project.id,
    shapeType: 'RECTANGULAR',
    displayUnit: 'ft',
    northAngleDeg: 0,
    rotationDeg: 0,
    frontWidthMm: plotW,
    rearWidthMm: plotW,
    leftLengthMm: plotD,
    rightLengthMm: plotD,
    enteredAreaSqFt: verified.metadata.statedSiteAreaSqFt ?? null,
    verticesMm: verts,
    boundarySides: sides,
    plotLevelOffsetMm: 150,
    surfaceSlopeDirection: null,
    soilOrDrainageNotes: `Converted from verified import "${imp.sourceFileName}".`,
    validation: validatePlotGeometry(verts, sides),
    updatedAt: now,
  };

  // 2. Build BuildingRequirementsData
  const reqsData: BuildingRequirementsData = {
    id: `req-${project.id}`,
    projectId: project.id,
    buildingType: project.buildingType,
    displayUnit: 'ft',
    totalFloors: verified.floors.length,
    floorCapMode: state.systemConfig.floorCapMode,
    floors: verified.floors.map((f) => ({
      level: f.level,
      label: f.label,
      floorKind: f.floorKind,
      floorHeightMm: f.floorHeightMm || 3000,
      isTerrace: f.floorKind === 'TERRACE',
      hasLift: f.hasLift,
      hasBalcony: verified.rooms.some((r) => r.floorLevel === f.level && r.roomType === 'BALCONY'),
    })),
    rooms:
      verified.rooms.length > 0
        ? verified.rooms.map((r) => ({
            id: r.id,
            type: r.roomType,
            name: r.name,
            floorLevel: r.floorLevel,
            quantity: 1,
            preferredWidthMm: r.widthMm,
            preferredDepthMm: r.depthMm,
            minWidthMm: Math.max(600, Math.round(r.widthMm * 0.85)),
            minDepthMm: Math.max(600, Math.round(r.depthMm * 0.85)),
            preferredOrientation: 'ANY',
            adjacentTo: [],
            mandatory: true,
          }))
        : [
            {
              id: 'imp-default-room',
              type: 'LIVING',
              name: 'Main Floor Hall',
              floorLevel: 0,
              quantity: 1,
              preferredWidthMm: 3600,
              preferredDepthMm: 4500,
              minWidthMm: 3000,
              minDepthMm: 3000,
              preferredOrientation: 'ANY',
              adjacentTo: [],
              mandatory: true,
            },
          ],
    includeStaircase: verified.floors.some((f) => f.hasStaircase),
    includeLift: verified.floors.some((f) => f.hasLift) || Boolean(verified.liftWidthMm),
    includeCourtyard: verified.rooms.some((r) => r.roomType === 'COURTYARD'),
    includeLightWell: false,
    includeParking: verified.rooms.some((r) => r.roomType === 'PARKING'),
    naturalLanguageNotes: verified.notes.join(' | '),
    updatedAt: now,
  };

  // 3. Build structured multi-floor DrawingDocument[] model passing through canonical coordinates
  const marginMm = 900;
  const maxUsableWidth = Math.max(4500, plotW - marginMm * 2);

  const drawings: DrawingDocument[] = verified.floors.map((fl) => {
    const floorRooms = verified.rooms.filter((r) => r.floorLevel === fl.level);
    const objects: DrawingObject[] = [];

    let cursorX = marginMm;
    let cursorY = marginMm;
    let rowMaxH = 0;

    floorRooms.forEach((rm, rIdx) => {
      if (cursorX + rm.widthMm > marginMm + maxUsableWidth && cursorX > marginMm) {
        cursorX = marginMm;
        cursorY += rowMaxH + 230;
        rowMaxH = 0;
      }

      const x1 = roundMm(cursorX);
      const y1 = roundMm(cursorY);
      const x2 = roundMm(cursorX + rm.widthMm);
      const y2 = roundMm(cursorY + rm.depthMm);

      objects.push({
        id: `imp-${fl.level}-room-${rIdx + 1}`,
        type: 'room',
        layer: 'room-labels',
        unit: 'mm',
        name: rm.name,
        roomType: rm.roomType,
        floorLevel: fl.level,
        polygon: [
          { x: x1, y: y1 },
          { x: x2, y: y1 },
          { x: x2, y: y2 },
          { x: x1, y: y2 },
        ],
        areaMm2: Math.round(rm.widthMm * rm.depthMm),
        widthMm: rm.widthMm,
        depthMm: rm.depthMm,
      });

      // Connected bounding walls around each room
      const wallSegs: Array<[{ x: number; y: number }, { x: number; y: number }]> = [
        [{ x: x1, y: y1 }, { x: x2, y: y1 }],
        [{ x: x2, y: y1 }, { x: x2, y: y2 }],
        [{ x: x2, y: y2 }, { x: x1, y: y2 }],
        [{ x: x1, y: y2 }, { x: x1, y: y1 }],
      ];
      wallSegs.forEach(([start, end], wIdx) => {
        objects.push({
          id: `imp-${fl.level}-wall-${rIdx + 1}-${wIdx}`,
          type: 'wall',
          layer: rIdx === 0 && wIdx === 0 ? 'external-walls' : 'internal-walls',
          unit: 'mm',
          start,
          end,
          thicknessMm: 150,
          isExternal: wIdx === 0 || wIdx === 3,
        });
      });

      // Corner reference columns if column grid detected
      if (verified.columnMarks.length > 0 && rIdx === 0) {
        objects.push({
          id: `imp-${fl.level}-col-1`,
          type: 'column',
          layer: 'structural-columns',
          unit: 'mm',
          position: { x: x1, y: y1 },
          widthMm: 230,
          depthMm: 300,
          rotationDeg: 0,
          mark: verified.columnMarks[0] || 'C1',
          isStructural: true,
        });
      }

      cursorX = x2 + 230;
      rowMaxH = Math.max(rowMaxH, rm.depthMm);
    });

    // Coordinated vertical core (staircase & lift) at fixed coordinates across all floors
    if (fl.hasStaircase) {
      objects.push({
        id: `imp-${fl.level}-stair`,
        type: 'staircase',
        layer: 'staircases',
        unit: 'mm',
        origin: { x: marginMm, y: Math.max(marginMm, plotD - marginMm - 3200) },
        widthMm: 2100,
        lengthMm: 3000,
        rotationDeg: 0,
        flightCount: 2,
        riserCount: 16,
      });
    }

    if (fl.hasLift || verified.liftWidthMm) {
      const lw = verified.liftWidthMm ?? 1500;
      const ll = verified.liftLengthMm ?? 1500;
      objects.push({
        id: `imp-${fl.level}-lift`,
        type: 'lift',
        layer: 'lifts',
        unit: 'mm',
        origin: { x: marginMm + 2300, y: Math.max(marginMm, plotD - marginMm - ll) },
        widthMm: lw,
        lengthMm: ll,
        rotationDeg: 0,
        mark: 'LIFT',
        label: 'LIFT',
      });
    }

    // Place verified opening marks on ground wall for marking schedules
    if (verified.openingSchedule.length > 0) {
      verified.openingSchedule.forEach((op, opIdx) => {
        const px = roundMm(marginMm + 900 + opIdx * 1400);
        if (op.kind === 'DOOR') {
          objects.push({
            id: `imp-${fl.level}-door-${opIdx + 1}`,
            type: 'door',
            layer: 'doors',
            unit: 'mm',
            hostWallId: null,
            position: { x: px, y: marginMm },
            angleDeg: 0,
            widthMm: op.widthMm,
            heightMm: op.heightMm,
            mark: op.mark,
            swingDirection: 'LEFT_IN',
          });
        } else {
          objects.push({
            id: `imp-${fl.level}-win-${opIdx + 1}`,
            type: 'window',
            layer: 'windows',
            unit: 'mm',
            hostWallId: null,
            position: { x: px, y: marginMm },
            angleDeg: 0,
            widthMm: op.widthMm,
            sillHeightMm: op.sillHeightMm,
            lintelHeightMm: op.sillHeightMm + op.heightMm,
            mark: op.mark,
          });
        }
      });
    }

    return {
      id: `drw-${project.id}-f${fl.level}`,
      projectId: project.id,
      designAlternativeId: null,
      floorLevel: fl.level,
      floorLabel: fl.label,
      floorKind: fl.floorKind,
      floorHeightMm: fl.floorHeightMm || 3000,
      versionNumber: 1,
      units: 'mm',
      displayUnit: 'ft',
      scale: verified.metadata.scale || 'N.T.S',
      coordinateSystem: 'CARTESIAN_MM_ORIGIN_BOTTOM_LEFT',
      layers: createDefaultLayers(),
      objects,
      statedBuiltUpSqFt: fl.statedBuiltUpSqFt ?? null,
      updatedAt: now,
    };
  });

  // 4. Create initial Drawing Sheet title block record from verified metadata
  const sheet: DrawingSheetRecord = {
    id: crypto.randomUUID(),
    projectId: project.id,
    drawingNumber: verified.metadata.drawingNumber || '1 OF 1',
    drawingTitle: verified.metadata.drawingTitle || `${project.name} Floor Plan`,
    sheetType: 'FLOOR_PLAN',
    sheetSize: 'A3',
    scale: verified.metadata.scale || 'N.T.S',
    revisionCode: verified.metadata.revisionCode || 'R0',
    issueDate: verified.metadata.issueDate || now.slice(0, 10),
    companyName: verified.metadata.companyName || 'ORVEXA Architectural Practice',
    companyAddress: verified.metadata.companyAddress || '',
    clientName: verified.metadata.clientName || project.name,
    projectCode: verified.metadata.projectCode || project.code,
    drawnBy: verified.metadata.drawnBy || req.authUser!.fullName,
    checkedBy: req.authUser!.fullName,
    approvedBy: '',
    floorLevelsIncluded: verified.floors.map((f) => f.level),
    notes: verified.notes.length > 0 ? verified.notes : ['Converted from verified source drawing.'],
    revisionHistory: [
      {
        revisionCode: verified.metadata.revisionCode || 'R0',
        date: verified.metadata.issueDate || now.slice(0, 10),
        summary: `Initial model conversion from verified import "${imp.sourceFileName}"`,
        authorName: req.authUser!.fullName,
      },
    ],
    updatedAt: now,
  };

  db.mutate((draft) => {
    draft.plots[project.id] = createdPlot!;
    draft.requirements[project.id] = reqsData;
    draft.drawings[project.id] = drawings;
    for (const d of drawings) {
      draft.drawingVersions[d.id] = [
        {
          id: crypto.randomUUID(),
          drawingId: d.id,
          projectId: project.id,
          versionNumber: 1,
          commitMessage: `Converted from verified import "${imp.sourceFileName}"`,
          createdByUserId: req.authUser!.id,
          createdByName: req.authUser!.fullName,
          createdAt: now,
          snapshot: structuredClone(d),
        },
      ];
    }
    if (!draft.drawingSheets[project.id]) draft.drawingSheets[project.id] = [];
    draft.drawingSheets[project.id].unshift(sheet);

    const targetImp = draft.projectImports.find((x) => x.id === imp.id)!;
    targetImp.status = 'CONVERTED_TO_MODEL';
    targetImp.convertedAt = now;
    targetImp.updatedAt = now;

    const proj = draft.projects.find((p) => p.id === project.id);
    if (proj) {
      proj.status = 'CAD_IN_PROGRESS';
      if (verified.metadata.siteLocation) proj.location = verified.metadata.siteLocation;
      proj.updatedAt = now;
    }

    draft.projectRevisions.unshift({
      id: crypto.randomUUID(),
      projectId: project.id,
      summary: `Converted verified import "${imp.sourceFileName}" into ${drawings.length}-floor structured CAD model`,
      actorUserId: req.authUser!.id,
      actorName: req.authUser!.fullName,
      createdAt: now,
    });
  });

  return res.json({
    success: true,
    data: {
      plot: createdPlot,
      requirements: reqsData,
      drawings,
      sheet,
    },
  });
});
