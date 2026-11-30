import { Router } from 'express';
import {
  boundingBox,
  polygonAreaMm2,
  validateDrawingGeometry,
} from '@orvexa/geometry-engine';
import { analyzeDrawingPackage } from '@orvexa/drawing-core';
import { evaluateProjectRegulations } from '@orvexa/regulatory-engine';
import type { Point2D, RoomDrawingObject, WallDrawingObject } from '@orvexa/shared-types';
import { db } from '../../infrastructure/database/local-store.ts';
import { runTrackedJob } from '../../infrastructure/queue/job-queue.ts';
import { type AuthenticatedRequest, requireAuth } from '../../common/middleware/auth.middleware.ts';
import { AppError, asyncHandler } from '../../common/middleware/error.middleware.ts';
import { getAuthorizedProject } from '../projects/projects.routes.ts';

export const validationRouter = Router({ mergeParams: true });
validationRouter.use(requireAuth);

export function evaluateFullProjectValidation(projectId: string) {
  const state = db.read();
  const project = state.projects.find((p) => p.id === projectId);
  if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');

  const plot = state.plots[projectId];
  if (!plot) throw new AppError(400, 'PLOT_REQUIRED', 'Plot must be configured before running validation.');

  const requirements = state.requirements[projectId];
  const drawings = state.drawings[projectId] ?? [];

  const groundDoc = drawings[0];
  const groundWalls = (groundDoc?.objects ?? []).filter((o): o is WallDrawingObject => o.type === 'wall');
  const groundRooms = (groundDoc?.objects ?? []).filter((o): o is RoomDrawingObject => o.type === 'room');

  const footprintPts: Point2D[] = [];
  for (const w of groundWalls) footprintPts.push(w.start, w.end);
  for (const r of groundRooms) footprintPts.push(...r.polygon);

  let footprintPoly: Point2D[] = [];
  if (footprintPts.length >= 3) {
    const b = boundingBox(footprintPts);
    footprintPoly = [
      { x: b.minX, y: b.minY },
      { x: b.maxX, y: b.minY },
      { x: b.maxX, y: b.maxY },
      { x: b.minX, y: b.maxY },
    ];
  }

  const allRooms = drawings.flatMap((d) =>
    d.objects.filter((o): o is RoomDrawingObject => o.type === 'room'),
  );
  const allWalls = drawings.flatMap((d) =>
    d.objects.filter((o): o is WallDrawingObject => o.type === 'wall'),
  );

  const totalBuiltUpAreaMm2 =
    allRooms.length > 0
      ? allRooms.reduce((sum, r) => sum + r.areaMm2, 0)
      : Math.round(polygonAreaMm2(footprintPoly)) * Math.max(1, drawings.length);

  const floorCount = drawings.length || requirements?.totalFloors || 1;
  const buildingHeightMm =
    drawings.reduce((s, d) => s + (d.floorHeightMm || 3000), 0) || floorCount * 3000;

  const regResult = evaluateProjectRegulations({
    projectId,
    designAlternativeId: project.selectedDesignId,
    drawingVersionId: groundDoc ? `v${groundDoc.versionNumber}` : null,
    state: project.state,
    localAuthority: project.localAuthority,
    buildingType: project.buildingType,
    plotVerticesMm: plot.verticesMm,
    boundarySides: plot.boundarySides,
    buildingFootprintMm: footprintPoly,
    totalBuiltUpAreaMm2,
    floorCount,
    buildingHeightMm,
    rules: state.regulatoryRules,
  });

  // Merge CAD drawing geometry checks
  if (drawings.length > 0) {
    const geomCheck = validateDrawingGeometry(allWalls, allRooms, regResult.buildableEnvelopeMm);
    for (const wid of geomCheck.disconnectedWallIds) {
      regResult.issues.push({
        id: `wall-disc-${wid}`,
        code: 'WALL_DISCONNECTED',
        severity: 'WARNING',
        category: 'WALL_CONNECTIVITY',
        status: 'FAIL',
        message: `Wall ${wid} has disconnected endpoints.`,
        details: 'Join or snap wall endpoints within 25 mm tolerance.',
        affectedObjectIds: [wid],
      });
    }
    for (const [rA, rB] of geomCheck.overlappingRoomPairs) {
      regResult.issues.push({
        id: `room-ov-${rA}-${rB}`,
        code: 'ROOM_OVERLAP',
        severity: 'ERROR',
        category: 'ROOM_OVERLAP',
        status: 'FAIL',
        message: `Rooms ${rA} and ${rB} overlap.`,
        details: 'Adjust room boundaries so spaces do not intersect.',
        affectedObjectIds: [rA, rB],
      });
      regResult.overallStatus = 'FAIL';
    }
    for (const wid of geomCheck.invalidDimensionWallIds) {
      regResult.issues.push({
        id: `wall-dim-${wid}`,
        code: 'INVALID_WALL_DIMENSION',
        severity: 'ERROR',
        category: 'GEOMETRY',
        status: 'FAIL',
        message: `Wall ${wid} has invalid length (<150mm) or thickness.`,
        details: 'Ensure wall length >= 150 mm and thickness between 75 mm and 600 mm.',
        affectedObjectIds: [wid],
      });
      regResult.overallStatus = 'FAIL';
    }

    const analysis = analyzeDrawingPackage({ projectId, drawings, plot });
    for (const inc of analysis.inconsistencies) {
      regResult.issues.push({
        id: inc.id,
        code: inc.code,
        severity: inc.severity,
        category: inc.code.includes('VERTICAL') || inc.code.includes('COLUMN')
          ? 'VERTICAL_COORDINATION'
          : 'INCONSISTENCY',
        status: inc.severity === 'ERROR' ? 'FAIL' : 'REQUIRES_PROFESSIONAL_REVIEW',
        message: inc.message,
        details: inc.details,
      });
      if (inc.severity === 'ERROR') {
        regResult.overallStatus = 'FAIL';
      }
    }
  }

  return regResult;
}

validationRouter.get('/validation', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const history = db.read().validations[project.id] ?? [];
  return res.json({ success: true, data: { latest: history[0] ?? null, history } });
});

validationRouter.post(
  '/validation/run',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const project = getAuthorizedProject(req, String(req.params.id));

    const { job, output } = await runTrackedJob(project.id, 'GEOMETRY_VALIDATION', async (updateProgress) => {
      const startMs = Date.now();
      updateProgress(40);
      const result = evaluateFullProjectValidation(project.id);
      const duration = Date.now() - startMs;

      db.mutate((draft) => {
        if (!draft.validations[project.id]) draft.validations[project.id] = [];
        draft.validations[project.id].unshift(result);
        draft.metrics.geometryTimingsMs.push(duration);
        const p = draft.projects.find((x) => x.id === project.id);
        if (p) {
          p.status = result.overallStatus === 'PASS' ? 'VALIDATED' : 'AWAITING_VALIDATION';
          p.updatedAt = new Date().toISOString();
        }
      });

      return { resultRefId: result.id, output: result };
    });

    return res.json({ success: true, data: { job, validation: output } });
  }),
);

validationRouter.post('/geometry/validate', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const result = evaluateFullProjectValidation(project.id);
  return res.json({ success: true, data: result });
});
