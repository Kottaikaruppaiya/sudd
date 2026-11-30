import crypto from 'node:crypto';
import { Router } from 'express';
import { createVersionSchema, duplicateFloorSchema, saveDrawingSchema } from '@orvexa/shared-schemas';
import {
  computeModelSchedulesAndQuantities,
  createDefaultLayers,
  generateCrossSection,
  generateElevations,
  serializeSchedulesToCsv,
} from '@orvexa/drawing-core';
import type {
  DrawingDocument,
  DrawingObject,
  DrawingVersionRecord,
  EstimationRatesConfig,
} from '@orvexa/shared-types';
import { appendAuditLog, db } from '../../infrastructure/database/local-store.ts';
import { type AuthenticatedRequest, requireAuth } from '../../common/middleware/auth.middleware.ts';
import { AppError, validateBody } from '../../common/middleware/error.middleware.ts';
import { getAuthorizedProject } from '../projects/projects.routes.ts';
import { evaluateFullProjectValidation } from '../validation/validation.routes.ts';

export const cadRouter = Router({ mergeParams: true });
cadRouter.use(requireAuth);

cadRouter.get('/drawings', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  let docs = db.read().drawings[project.id] ?? [];

  // If no design has been selected yet, initialize a blank editable ground floor drawing document
  if (docs.length === 0) {
    const plot = db.read().plots[project.id];
    const reqs = db.read().requirements[project.id];
    const floorCount = reqs?.totalFloors ?? 1;
    const now = new Date().toISOString();
    const initialDocs: DrawingDocument[] = Array.from({ length: floorCount }).map((_, idx) => ({
      id: `drw-${project.id}-f${idx}`,
      projectId: project.id,
      designAlternativeId: null,
      floorLevel: idx,
      floorLabel: reqs?.floors[idx]?.label ?? (idx === 0 ? 'Ground Floor' : `Floor ${idx}`),
      floorHeightMm: reqs?.floors[idx]?.floorHeightMm ?? 3000,
      versionNumber: 1,
      units: 'mm',
      displayUnit: plot?.displayUnit ?? 'ft',
      scale: '1:100',
      coordinateSystem: 'CARTESIAN_MM_ORIGIN_BOTTOM_LEFT',
      layers: createDefaultLayers(),
      objects: [],
      updatedAt: now,
    }));

    db.mutate((draft) => {
      draft.drawings[project.id] = initialDocs;
      for (const d of initialDocs) {
        draft.drawingVersions[d.id] = [
          {
            id: crypto.randomUUID(),
            drawingId: d.id,
            projectId: project.id,
            versionNumber: 1,
            commitMessage: 'Initial blank CAD workspace',
            createdByUserId: req.authUser!.id,
            createdByName: req.authUser!.fullName,
            createdAt: now,
            snapshot: structuredClone(d),
          },
        ];
      }
    });
    docs = initialDocs;
  }

  return res.json({ success: true, data: docs });
});

cadRouter.patch('/drawings/:drawingId', validateBody(saveDrawingSchema), (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const body = req.body as {
    objects: DrawingObject[];
    layers?: DrawingDocument['layers'];
    floorHeightMm?: number;
    commitMessage?: string;
  };

  const now = new Date().toISOString();
  const updated = db.mutate((draft) => {
    const list = draft.drawings[project.id] ?? [];
    const doc = list.find((d) => d.id === req.params.drawingId);
    if (!doc) return null;

    doc.objects = body.objects;
    if (body.layers) doc.layers = body.layers;
    if (body.floorHeightMm) doc.floorHeightMm = body.floorHeightMm;
    doc.versionNumber += 1;
    doc.updatedAt = now;

    if (!draft.drawingVersions[doc.id]) draft.drawingVersions[doc.id] = [];
    draft.drawingVersions[doc.id].unshift({
      id: crypto.randomUUID(),
      drawingId: doc.id,
      projectId: project.id,
      versionNumber: doc.versionNumber,
      commitMessage: body.commitMessage ?? `CAD edit saved (v${doc.versionNumber})`,
      createdByUserId: req.authUser!.id,
      createdByName: req.authUser!.fullName,
      createdAt: now,
      snapshot: structuredClone(doc),
    });

    const p = draft.projects.find((x) => x.id === project.id);
    if (p) {
      p.status = 'CAD_IN_PROGRESS';
      p.updatedAt = now;
    }

    appendAuditLog(draft, {
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'CAD_SAVE',
      targetType: 'DRAWING',
      targetId: doc.id,
      details: `Saved ${doc.floorLabel} v${doc.versionNumber} on ${project.code}`,
    });

    return doc;
  });

  if (!updated) throw new AppError(404, 'DRAWING_NOT_FOUND', 'Drawing document not found.');

  // Immediate post-edit validation if plot exists
  let validation = null;
  if (db.read().plots[project.id]) {
    validation = evaluateFullProjectValidation(project.id);
    db.mutate((draft) => {
      if (!draft.validations[project.id]) draft.validations[project.id] = [];
      draft.validations[project.id].unshift(validation!);
    });
  }

  return res.json({ success: true, data: { drawing: updated, validation } });
});

cadRouter.get('/drawings/:drawingId/versions', (req: AuthenticatedRequest, res) => {
  getAuthorizedProject(req, String(req.params.id));
  const versions = db.read().drawingVersions[String(req.params.drawingId)] ?? [];
  return res.json({ success: true, data: versions });
});

cadRouter.post(
  '/drawings/:drawingId/versions',
  validateBody(createVersionSchema),
  (req: AuthenticatedRequest, res) => {
    const project = getAuthorizedProject(req, String(req.params.id));
    const { commitMessage } = req.body as { commitMessage: string };
    const doc = (db.read().drawings[project.id] ?? []).find((d) => d.id === req.params.drawingId);
    if (!doc) throw new AppError(404, 'DRAWING_NOT_FOUND', 'Drawing document not found.');

    const now = new Date().toISOString();
    const record: DrawingVersionRecord = db.mutate((draft) => {
      const target = (draft.drawings[project.id] ?? []).find((d) => d.id === req.params.drawingId)!;
      target.versionNumber += 1;
      target.updatedAt = now;
      const ver: DrawingVersionRecord = {
        id: crypto.randomUUID(),
        drawingId: target.id,
        projectId: project.id,
        versionNumber: target.versionNumber,
        commitMessage,
        createdByUserId: req.authUser!.id,
        createdByName: req.authUser!.fullName,
        createdAt: now,
        snapshot: structuredClone(target),
      };
      if (!draft.drawingVersions[target.id]) draft.drawingVersions[target.id] = [];
      draft.drawingVersions[target.id].unshift(ver);
      return ver;
    });

    return res.status(201).json({ success: true, data: record });
  },
);

cadRouter.post('/drawings/:drawingId/restore/:versionId', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const versions = db.read().drawingVersions[String(req.params.drawingId)] ?? [];
  const targetVer = versions.find((v) => v.id === req.params.versionId);
  if (!targetVer) throw new AppError(404, 'VERSION_NOT_FOUND', 'Drawing version not found.');

  const now = new Date().toISOString();
  const restored = db.mutate((draft) => {
    const list = draft.drawings[project.id] ?? [];
    const idx = list.findIndex((d) => d.id === req.params.drawingId);
    if (idx === -1) return null;
    const nextVersionNumber = list[idx].versionNumber + 1;
    const snap = structuredClone(targetVer.snapshot);
    snap.versionNumber = nextVersionNumber;
    snap.updatedAt = now;
    list[idx] = snap;

    draft.drawingVersions[snap.id].unshift({
      id: crypto.randomUUID(),
      drawingId: snap.id,
      projectId: project.id,
      versionNumber: nextVersionNumber,
      commitMessage: `Restored from v${targetVer.versionNumber}`,
      createdByUserId: req.authUser!.id,
      createdByName: req.authUser!.fullName,
      createdAt: now,
      snapshot: structuredClone(snap),
    });
    return snap;
  });

  if (!restored) throw new AppError(404, 'DRAWING_NOT_FOUND', 'Drawing document not found.');
  return res.json({ success: true, data: restored });
});

cadRouter.post(
  '/drawings/:drawingId/duplicate',
  validateBody(duplicateFloorSchema),
  (req: AuthenticatedRequest, res) => {
    const project = getAuthorizedProject(req, String(req.params.id));
    const body = req.body as { floorLabel?: string; includeFurniture?: boolean };
    const state = db.read();
    const docs = state.drawings[project.id] ?? [];
    const source = docs.find((d) => d.id === req.params.drawingId);
    if (!source) throw new AppError(404, 'DRAWING_NOT_FOUND', 'Source floor drawing not found.');

    const maxFloors = state.systemConfig.floorCapMode === 'FIVE_TOTAL_STOREYS' ? 5 : 6;
    if (docs.length >= maxFloors) {
      throw new AppError(
        400,
        'FLOOR_CAP_EXCEEDED',
        `System floor cap (${state.systemConfig.floorCapMode}) limits this building to ${maxFloors} levels.`,
      );
    }

    const nextLevel = docs.reduce((max, d) => Math.max(max, d.floorLevel), -1) + 1;
    const defaultLabel =
      nextLevel === 0
        ? 'Ground Floor'
        : nextLevel === 1
          ? 'First Floor'
          : nextLevel === 2
            ? 'Second Floor'
            : nextLevel === 3
              ? 'Third Floor'
              : nextLevel === 4
                ? 'Fourth Floor'
                : 'Fifth Floor';
    const floorLabel = body.floorLabel?.trim() || defaultLabel;
    const now = new Date().toISOString();
    const newId = `drw-${project.id}-f${nextLevel}-${Date.now()}`;

    const copiedObjects: DrawingObject[] = source.objects
      .filter((obj) => body.includeFurniture || obj.layer !== 'furniture')
      .map((obj, idx) => {
        const clone = structuredClone(obj);
        clone.id = `${obj.type}-dup-${nextLevel}-${idx}-${Date.now()}`;
        if (clone.type === 'room') {
          clone.floorLevel = nextLevel;
        }
        return clone;
      });

    const newDoc: DrawingDocument = {
      ...structuredClone(source),
      id: newId,
      floorLevel: nextLevel,
      floorLabel,
      versionNumber: 1,
      objects: copiedObjects,
      updatedAt: now,
    };

    db.mutate((draft) => {
      if (!draft.drawings[project.id]) draft.drawings[project.id] = [];
      draft.drawings[project.id].push(newDoc);
      draft.drawingVersions[newId] = [
        {
          id: crypto.randomUUID(),
          drawingId: newId,
          projectId: project.id,
          versionNumber: 1,
          commitMessage: `Duplicated from ${source.floorLabel}`,
          createdByUserId: req.authUser!.id,
          createdByName: req.authUser!.fullName,
          createdAt: now,
          snapshot: structuredClone(newDoc),
        },
      ];
      appendAuditLog(draft, {
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'CAD_FLOOR_DUPLICATE',
        targetType: 'DRAWING',
        targetId: newId,
        details: `Duplicated ${source.floorLabel} to ${floorLabel} on ${project.code}`,
      });
    });

    return res.status(201).json({ success: true, data: newDoc });
  },
);

cadRouter.post('/drawings/floors', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const state = db.read();
  const docs = state.drawings[project.id] ?? [];
  const maxFloors = state.systemConfig.floorCapMode === 'FIVE_TOTAL_STOREYS' ? 5 : 6;
  if (docs.length >= maxFloors) {
    throw new AppError(
      400,
      'FLOOR_CAP_EXCEEDED',
      `System floor cap (${state.systemConfig.floorCapMode}) limits this building to ${maxFloors} levels.`,
    );
  }
  const nextLevel = docs.reduce((max, d) => Math.max(max, d.floorLevel), -1) + 1;
  const floorLabel =
    typeof req.body?.floorLabel === 'string' && req.body.floorLabel.trim()
      ? req.body.floorLabel.trim()
      : `Floor ${nextLevel}`;
  const now = new Date().toISOString();
  const plot = state.plots[project.id];
  const newId = `drw-${project.id}-f${nextLevel}-${Date.now()}`;
  const newDoc: DrawingDocument = {
    id: newId,
    projectId: project.id,
    designAlternativeId: null,
    floorLevel: nextLevel,
    floorLabel,
    floorHeightMm: 3000,
    versionNumber: 1,
    units: 'mm',
    displayUnit: plot?.displayUnit ?? 'ft',
    scale: '1:100',
    coordinateSystem: 'CARTESIAN_MM_ORIGIN_BOTTOM_LEFT',
    layers: createDefaultLayers(),
    objects: [],
    updatedAt: now,
  };

  db.mutate((draft) => {
    if (!draft.drawings[project.id]) draft.drawings[project.id] = [];
    draft.drawings[project.id].push(newDoc);
    draft.drawingVersions[newId] = [
      {
        id: crypto.randomUUID(),
        drawingId: newId,
        projectId: project.id,
        versionNumber: 1,
        commitMessage: `Added blank floor ${floorLabel}`,
        createdByUserId: req.authUser!.id,
        createdByName: req.authUser!.fullName,
        createdAt: now,
        snapshot: structuredClone(newDoc),
      },
    ];
  });

  return res.status(201).json({ success: true, data: newDoc });
});

cadRouter.get('/elevations', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const docs = db.read().drawings[project.id] ?? [];
  return res.json({ success: true, data: generateElevations(docs) });
});

cadRouter.get('/sections', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const axis = req.query.axis === 'Y' ? 'Y' : 'X';
  const docs = db.read().drawings[project.id] ?? [];
  return res.json({ success: true, data: generateCrossSection(docs, axis) });
});

function parseRateOverrides(query: Record<string, unknown>): Partial<EstimationRatesConfig> {
  const out: Partial<EstimationRatesConfig> = {};
  const num = (key: string) => {
    const v = Number(query[key]);
    return Number.isFinite(v) && v > 0 ? v : undefined;
  };
  if (num('masonryRatePerSqM')) out.masonryRatePerSqM = num('masonryRatePerSqM');
  if (num('rccSlabRatePerSqM')) out.rccSlabRatePerSqM = num('rccSlabRatePerSqM');
  if (num('doorUnitRate')) out.doorUnitRate = num('doorUnitRate');
  if (num('windowUnitRate')) out.windowUnitRate = num('windowUnitRate');
  if (num('staircasePerFloorRate')) out.staircasePerFloorRate = num('staircasePerFloorRate');
  if (num('finishingAndServicesMultiplier')) {
    out.finishingAndServicesMultiplier = Math.max(1, num('finishingAndServicesMultiplier')!);
  }
  return out;
}

cadRouter.get('/schedules', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const state = db.read();
  const docs = state.drawings[project.id] ?? [];
  const plot = state.plots[project.id] ?? null;
  const baseRates = state.systemConfig.estimationRates ?? {};
  const overrides = parseRateOverrides(req.query as Record<string, unknown>);
  const result = computeModelSchedulesAndQuantities(docs, plot, {
    ...baseRates,
    ...overrides,
  });
  return res.json({ success: true, data: result });
});

cadRouter.get('/schedules/export.csv', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const state = db.read();
  const docs = state.drawings[project.id] ?? [];
  const plot = state.plots[project.id] ?? null;
  const baseRates = state.systemConfig.estimationRates ?? {};
  const overrides = parseRateOverrides(req.query as Record<string, unknown>);
  const result = computeModelSchedulesAndQuantities(docs, plot, {
    ...baseRates,
    ...overrides,
  });
  const csv = serializeSchedulesToCsv(result, project.code);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${project.code}-schedules.csv"`);
  return res.send(csv);
});
