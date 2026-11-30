import crypto from 'node:crypto';
import { Router } from 'express';
import { upsertPlotSchema } from '@orvexa/shared-schemas';
import { distanceBetween, validatePlotGeometry } from '@orvexa/geometry-engine';
import type { PlotData } from '@orvexa/shared-types';
import { db } from '../../infrastructure/database/local-store.ts';
import { type AuthenticatedRequest, requireAuth } from '../../common/middleware/auth.middleware.ts';
import { validateBody } from '../../common/middleware/error.middleware.ts';
import { getAuthorizedProject } from '../projects/projects.routes.ts';

export const plotsRouter = Router({ mergeParams: true });
plotsRouter.use(requireAuth);

plotsRouter.get('/', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const plot = db.read().plots[project.id] ?? null;
  return res.json({ success: true, data: plot });
});

function savePlot(req: AuthenticatedRequest) {
  const project = getAuthorizedProject(req, String(req.params.id));
  const body = req.body as Omit<PlotData, 'id' | 'projectId' | 'validation' | 'updatedAt'>;
  const now = new Date().toISOString();

  // Recompute authoritative edge lengths from vertices without altering user enteredLengthMm
  const sides = body.boundarySides.map((side, idx) => {
    const a = body.verticesMm[idx];
    const b = body.verticesMm[(idx + 1) % body.verticesMm.length];
    return {
      ...side,
      edgeIndex: idx,
      computedLengthMm: a && b ? distanceBetween(a, b) : side.computedLengthMm,
      isRoadFacing: side.classification === 'PUBLIC_ROAD' || side.classification === 'PRIVATE_ROAD',
    };
  });

  const validation = validatePlotGeometry(body.verticesMm, sides);
  const plotRecord: PlotData = {
    id: db.read().plots[project.id]?.id ?? `plot-${project.id}`,
    projectId: project.id,
    shapeType: body.shapeType,
    displayUnit: body.displayUnit,
    northAngleDeg: body.northAngleDeg,
    rotationDeg: body.rotationDeg,
    frontWidthMm: body.frontWidthMm,
    rearWidthMm: body.rearWidthMm,
    leftLengthMm: body.leftLengthMm,
    rightLengthMm: body.rightLengthMm,
    enteredAreaSqFt: body.enteredAreaSqFt,
    verticesMm: body.verticesMm,
    boundarySides: sides,
    plotLevelOffsetMm: body.plotLevelOffsetMm,
    surfaceSlopeDirection: body.surfaceSlopeDirection,
    soilOrDrainageNotes: body.soilOrDrainageNotes,
    validation,
    updatedAt: now,
  };

  db.mutate((draft) => {
    draft.plots[project.id] = plotRecord;
    const proj = draft.projects.find((p) => p.id === project.id);
    if (proj) {
      if (proj.status === 'DRAFT' && validation.isValid) {
        proj.status = 'PLOT_CONFIGURED';
      }
      proj.updatedAt = now;
    }
    draft.projectRevisions.unshift({
      id: crypto.randomUUID(),
      projectId: project.id,
      summary: `Plot geometry updated (${validation.areaSqFt} sq.ft · ${validation.isValid ? 'Valid' : 'Has Errors'})`,
      actorUserId: req.authUser!.id,
      actorName: req.authUser!.fullName,
      createdAt: now,
    });
  });

  return plotRecord;
}

plotsRouter.post('/', validateBody(upsertPlotSchema), (req: AuthenticatedRequest, res) => {
  const saved = savePlot(req);
  return res.status(201).json({ success: true, data: saved });
});

plotsRouter.patch('/', validateBody(upsertPlotSchema), (req: AuthenticatedRequest, res) => {
  const saved = savePlot(req);
  return res.json({ success: true, data: saved });
});

plotsRouter.post('/validate', validateBody(upsertPlotSchema), (req: AuthenticatedRequest, res) => {
  getAuthorizedProject(req, String(req.params.id));
  const body = req.body as Omit<PlotData, 'id' | 'projectId' | 'validation' | 'updatedAt'>;
  const validation = validatePlotGeometry(body.verticesMm, body.boundarySides);
  return res.json({ success: true, data: validation });
});
