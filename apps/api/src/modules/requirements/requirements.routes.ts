import crypto from 'node:crypto';
import { Router } from 'express';
import { upsertRequirementsSchema, upsertVastuSchema } from '@orvexa/shared-schemas';
import { createDefaultVastuProfile } from '@orvexa/design-contracts';
import type { BuildingRequirementsData, VastuProfileData } from '@orvexa/shared-types';
import { db } from '../../infrastructure/database/local-store.ts';
import { type AuthenticatedRequest, requireAuth } from '../../common/middleware/auth.middleware.ts';
import { AppError, validateBody } from '../../common/middleware/error.middleware.ts';
import { getAuthorizedProject } from '../projects/projects.routes.ts';

export const requirementsRouter = Router({ mergeParams: true });
requirementsRouter.use(requireAuth);

requirementsRouter.get('/', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const reqData = db.read().requirements[project.id] ?? null;
  const vastu = db.read().vastuProfiles[project.id] ?? createDefaultVastuProfile(project.id);
  return res.json({
    success: true,
    data: {
      requirements: reqData,
      vastu,
      floorCapMode: db.read().systemConfig.floorCapMode,
    },
  });
});

function saveRequirements(req: AuthenticatedRequest) {
  const project = getAuthorizedProject(req, String(req.params.id));
  const floorCapMode = db.read().systemConfig.floorCapMode;
  const maxAllowed = floorCapMode === 'FIVE_TOTAL_STOREYS' ? 5 : 6;
  const body = req.body as Omit<BuildingRequirementsData, 'id' | 'projectId' | 'floorCapMode' | 'updatedAt'>;

  if (body.totalFloors > maxAllowed) {
    throw new AppError(
      400,
      'FLOOR_CAP_EXCEEDED',
      `Configured floor policy (${floorCapMode}) allows a maximum of ${maxAllowed} floor levels.`,
    );
  }

  const now = new Date().toISOString();
  const record: BuildingRequirementsData = {
    id: db.read().requirements[project.id]?.id ?? `req-${project.id}`,
    projectId: project.id,
    buildingType: body.buildingType,
    displayUnit: body.displayUnit,
    totalFloors: body.totalFloors,
    floorCapMode,
    floors: body.floors.slice(0, body.totalFloors),
    rooms: body.rooms,
    includeStaircase: body.includeStaircase,
    includeLift: body.includeLift,
    includeCourtyard: body.includeCourtyard,
    includeLightWell: body.includeLightWell,
    includeParking: body.includeParking,
    naturalLanguageNotes: body.naturalLanguageNotes,
    updatedAt: now,
  };

  db.mutate((draft) => {
    draft.requirements[project.id] = record;
    const proj = draft.projects.find((p) => p.id === project.id);
    if (proj) {
      if (proj.status === 'DRAFT' || proj.status === 'PLOT_CONFIGURED') {
        proj.status = 'REQUIREMENTS_SET';
      }
      proj.updatedAt = now;
    }
    draft.projectRevisions.unshift({
      id: crypto.randomUUID(),
      projectId: project.id,
      summary: `Building requirements saved (${record.totalFloors} floors, ${record.rooms.length} room specs)`,
      actorUserId: req.authUser!.id,
      actorName: req.authUser!.fullName,
      createdAt: now,
    });
  });

  return record;
}

requirementsRouter.post('/', validateBody(upsertRequirementsSchema), (req: AuthenticatedRequest, res) => {
  const saved = saveRequirements(req);
  return res.status(201).json({ success: true, data: saved });
});

requirementsRouter.patch('/', validateBody(upsertRequirementsSchema), (req: AuthenticatedRequest, res) => {
  const saved = saveRequirements(req);
  return res.json({ success: true, data: saved });
});

requirementsRouter.put('/vastu', validateBody(upsertVastuSchema), (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const body = req.body as Pick<VastuProfileData, 'enabled' | 'preferences'>;
  const now = new Date().toISOString();

  const record: VastuProfileData = {
    id: db.read().vastuProfiles[project.id]?.id ?? `vastu-${project.id}`,
    projectId: project.id,
    enabled: body.enabled,
    preferences: body.preferences,
    updatedAt: now,
  };

  db.mutate((draft) => {
    draft.vastuProfiles[project.id] = record;
    draft.projectRevisions.unshift({
      id: crypto.randomUUID(),
      projectId: project.id,
      summary: `Vastu preferences updated (${record.enabled ? 'Enabled' : 'Disabled'})`,
      actorUserId: req.authUser!.id,
      actorName: req.authUser!.fullName,
      createdAt: now,
    });
  });

  return res.json({ success: true, data: record });
});
