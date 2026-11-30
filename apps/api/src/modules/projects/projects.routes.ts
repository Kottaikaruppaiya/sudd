import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import {
  assignProjectSchema,
  createProjectSchema,
  updateProjectSchema,
  uploadProjectDocumentSchema,
} from '@orvexa/shared-schemas';
import { createDefaultVastuProfile } from '@orvexa/design-contracts';
import type { ProjectRecord, ProjectStatus } from '@orvexa/shared-types';
import { appendAuditLog, db } from '../../infrastructure/database/local-store.ts';
import { privateStorage } from '../../infrastructure/storage/private-storage.ts';
import {
  type AuthenticatedRequest,
  canUserAccessProject,
  requireAuth,
  requirePermission,
} from '../../common/middleware/auth.middleware.ts';
import { AppError, asyncHandler, validateBody } from '../../common/middleware/error.middleware.ts';

export const projectsRouter = Router();
projectsRouter.use(requireAuth);

export function getAuthorizedProject(req: AuthenticatedRequest, projectId: string): ProjectRecord {
  const project = db.read().projects.find((p) => p.id === projectId);
  if (!project) {
    throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
  }
  if (!req.authUser || !canUserAccessProject(req.authUser, project)) {
    throw new AppError(403, 'PROJECT_FORBIDDEN', 'You do not have permission to access this project.');
  }
  return project;
}

projectsRouter.get('/', (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const search = String(req.query.search || '').trim().toLowerCase();
  const status = String(req.query.status || '').trim();
  const includeArchived = req.query.includeArchived === 'true';
  const sort = String(req.query.sort || 'updatedAt_desc');

  let list = db.read().projects.filter((p) => canUserAccessProject(user, p));
  if (!includeArchived) {
    list = list.filter((p) => !p.isArchived && p.status !== 'ARCHIVED');
  }
  if (status && status !== 'ALL') {
    list = list.filter((p) => p.status === status);
  }
  if (search) {
    list = list.filter(
      (p) =>
        p.name.toLowerCase().includes(search) ||
        p.code.toLowerCase().includes(search) ||
        p.location.toLowerCase().includes(search) ||
        p.district.toLowerCase().includes(search),
    );
  }

  list = [...list].sort((a, b) => {
    if (sort === 'name_asc') return a.name.localeCompare(b.name);
    if (sort === 'createdAt_desc') return b.createdAt.localeCompare(a.createdAt);
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  return res.json({ success: true, data: list });
});

projectsRouter.post('/', validateBody(createProjectSchema), (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const body = req.body as {
    name: string;
    location: string;
    state: string;
    district: string;
    localAuthority: string;
    buildingType: ProjectRecord['buildingType'];
    assignedAdminId?: string | null;
    clientName?: string;
    clientPhone?: string;
    clientEmail?: string;
    expectedCompletionDate?: string | null;
    internalNotes?: string;
  };

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const count = db.read().projects.length + 1;
  const code = `ORV-${body.state.slice(0, 2).toUpperCase()}-${String(count).padStart(4, '0')}`;

  const targetAdminId =
    user.role === 'SUPER_ADMIN' && body.assignedAdminId !== undefined
      ? body.assignedAdminId
      : user.id;
  const adminUser = targetAdminId ? db.read().users.find((u) => u.id === targetAdminId) : null;

  const created = db.mutate((draft) => {
    const proj: ProjectRecord = {
      id,
      code,
      name: body.name,
      location: body.location,
      state: body.state,
      district: body.district,
      localAuthority: body.localAuthority,
      jurisdictionId: null,
      buildingType: body.buildingType,
      clientName: body.clientName,
      clientPhone: body.clientPhone,
      clientEmail: body.clientEmail,
      expectedCompletionDate: body.expectedCompletionDate ?? null,
      internalNotes: body.internalNotes,
      status: 'DRAFT',
      assignedAdminId: adminUser?.id ?? null,
      assignedAdminName: adminUser?.fullName ?? null,
      createdByUserId: user.id,
      selectedDesignId: null,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    };
    draft.projects.unshift(proj);
    draft.vastuProfiles[id] = createDefaultVastuProfile(id);
    draft.projectRevisions.unshift({
      id: crypto.randomUUID(),
      projectId: id,
      summary: `Project created (${code})`,
      actorUserId: user.id,
      actorName: user.fullName,
      createdAt: now,
    });
    appendAuditLog(draft, {
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'PROJECT_CREATE',
      targetType: 'PROJECT',
      targetId: id,
      details: `Created project ${code} (${body.name})`,
    });
    return proj;
  });

  return res.status(201).json({ success: true, data: created });
});

projectsRouter.get('/:id', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const state = db.read();
  return res.json({
    success: true,
    data: {
      project,
      hasPlot: Boolean(state.plots[project.id]),
      hasRequirements: Boolean(state.requirements[project.id]),
      hasVastu: Boolean(state.vastuProfiles[project.id]),
      hasSiteAnalysis: Boolean(state.siteAnalyses[project.id]),
      designCount: (state.designs[project.id] ?? []).length,
      drawingCount: (state.drawings[project.id] ?? []).length,
      latestValidation: (state.validations[project.id] ?? [])[0] ?? null,
      revisions: state.projectRevisions.filter((r) => r.projectId === project.id),
    },
  });
});

projectsRouter.patch('/:id', validateBody(updateProjectSchema), (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const body = req.body as Partial<ProjectRecord> & { status?: ProjectStatus };
  const now = new Date().toISOString();

  const updated = db.mutate((draft) => {
    const target = draft.projects.find((p) => p.id === project.id)!;
    if (body.name !== undefined) target.name = body.name;
    if (body.location !== undefined) target.location = body.location;
    if (body.state !== undefined) target.state = body.state;
    if (body.district !== undefined) target.district = body.district;
    if (body.localAuthority !== undefined) target.localAuthority = body.localAuthority;
    if (body.buildingType !== undefined) target.buildingType = body.buildingType;
    if (body.clientName !== undefined) target.clientName = body.clientName;
    if (body.clientPhone !== undefined) target.clientPhone = body.clientPhone;
    if (body.clientEmail !== undefined) target.clientEmail = body.clientEmail;
    if (body.expectedCompletionDate !== undefined) target.expectedCompletionDate = body.expectedCompletionDate;
    if (body.internalNotes !== undefined) target.internalNotes = body.internalNotes;
    if (body.status !== undefined) target.status = body.status;
    if (body.isArchived !== undefined) {
      target.isArchived = body.isArchived;
      if (body.isArchived) target.status = 'ARCHIVED';
      else if (target.status === 'ARCHIVED') target.status = 'DRAFT';
    }
    target.updatedAt = now;
    draft.projectRevisions.unshift({
      id: crypto.randomUUID(),
      projectId: project.id,
      summary: `Project metadata updated${body.status ? ` (status: ${body.status})` : ''}`,
      actorUserId: req.authUser!.id,
      actorName: req.authUser!.fullName,
      createdAt: now,
    });
    return target;
  });

  return res.json({ success: true, data: updated });
});

projectsRouter.post(
  '/:id/assign',
  requirePermission('projects:assign'),
  validateBody(assignProjectSchema),
  (req: AuthenticatedRequest, res) => {
    const project = getAuthorizedProject(req, String(req.params.id));
    const { assignedAdminId } = req.body as { assignedAdminId: string | null };
    const admin = assignedAdminId ? db.read().users.find((u) => u.id === assignedAdminId) : null;
    if (assignedAdminId && (!admin || !admin.isActive)) {
      throw new AppError(400, 'INVALID_ADMIN', 'Assigned Admin account does not exist or is inactive.');
    }

    const now = new Date().toISOString();
    const updated = db.mutate((draft) => {
      const target = draft.projects.find((p) => p.id === project.id)!;
      target.assignedAdminId = admin?.id ?? null;
      target.assignedAdminName = admin?.fullName ?? null;
      target.updatedAt = now;
      draft.projectRevisions.unshift({
        id: crypto.randomUUID(),
        projectId: project.id,
        summary: admin ? `Assigned to ${admin.fullName}` : 'Unassigned admin',
        actorUserId: req.authUser!.id,
        actorName: req.authUser!.fullName,
        createdAt: now,
      });
      return target;
    });

    return res.json({ success: true, data: updated });
  },
);

projectsRouter.post('/:id/duplicate', (req: AuthenticatedRequest, res) => {
  const source = getAuthorizedProject(req, String(req.params.id));
  const now = new Date().toISOString();
  const newId = crypto.randomUUID();
  const count = db.read().projects.length + 1;
  const code = `ORV-${source.state.slice(0, 2).toUpperCase()}-${String(count).padStart(4, '0')}`;

  const duplicated = db.mutate((draft) => {
    const copy: ProjectRecord = {
      ...source,
      id: newId,
      code,
      name: `${source.name} (Copy)`,
      status: 'DRAFT',
      selectedDesignId: null,
      isArchived: false,
      createdByUserId: req.authUser!.id,
      createdAt: now,
      updatedAt: now,
    };
    draft.projects.unshift(copy);
    if (draft.plots[source.id]) {
      draft.plots[newId] = { ...structuredClone(draft.plots[source.id]), id: `plot-${newId}`, projectId: newId, updatedAt: now };
    }
    if (draft.requirements[source.id]) {
      draft.requirements[newId] = { ...structuredClone(draft.requirements[source.id]), id: `req-${newId}`, projectId: newId, updatedAt: now };
    }
    if (draft.vastuProfiles[source.id]) {
      draft.vastuProfiles[newId] = { ...structuredClone(draft.vastuProfiles[source.id]), id: `vastu-${newId}`, projectId: newId, updatedAt: now };
    }
    draft.projectRevisions.unshift({
      id: crypto.randomUUID(),
      projectId: newId,
      summary: `Duplicated from ${source.code}`,
      actorUserId: req.authUser!.id,
      actorName: req.authUser!.fullName,
      createdAt: now,
    });
    return copy;
  });

  return res.status(201).json({ success: true, data: duplicated });
});

projectsRouter.delete('/:id', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const now = new Date().toISOString();
  const archived = db.mutate((draft) => {
    const target = draft.projects.find((p) => p.id === project.id)!;
    target.isArchived = true;
    target.status = 'ARCHIVED';
    target.updatedAt = now;
    draft.projectRevisions.unshift({
      id: crypto.randomUUID(),
      projectId: project.id,
      summary: 'Project archived (soft deletion per retention policy)',
      actorUserId: req.authUser!.id,
      actorName: req.authUser!.fullName,
      createdAt: now,
    });
    appendAuditLog(draft, {
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'PROJECT_ARCHIVE',
      targetType: 'PROJECT',
      targetId: project.id,
      details: `Archived project ${project.code}`,
    });
    return target;
  });
  return res.json({ success: true, data: archived });
});

const ALLOWED_DOC_EXTS = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.dxf', '.txt', '.csv']);

projectsRouter.get('/:id/documents', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const docs = (db.read().projectDocuments[project.id] ?? []).map(
    ({ storagePath: _omit, ...publicDoc }) => publicDoc,
  );
  return res.json({ success: true, data: docs });
});

projectsRouter.post(
  '/:id/documents',
  validateBody(uploadProjectDocumentSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const project = getAuthorizedProject(req, String(req.params.id));
    const body = req.body as {
      fileName: string;
      mimeType: string;
      category: 'SURVEY_SKETCH' | 'SITE_PHOTO' | 'SOIL_REPORT' | 'REFERENCE_DRAWING' | 'OTHER';
      base64Data: string;
    };

    const safeBaseName = path.basename(body.fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
    const ext = path.extname(safeBaseName).toLowerCase();
    if (!ALLOWED_DOC_EXTS.has(ext)) {
      throw new AppError(
        400,
        'UNSUPPORTED_DOCUMENT_TYPE',
        'Supported reference files: PDF, PNG, JPG, WEBP, DXF, TXT, CSV.',
      );
    }

    const cleanB64 = body.base64Data.includes(',')
      ? body.base64Data.split(',')[1]
      : body.base64Data;
    const buf = Buffer.from(cleanB64, 'base64');
    if (buf.byteLength === 0 || buf.byteLength > 4 * 1024 * 1024) {
      throw new AppError(400, 'INVALID_FILE_SIZE', 'Document must be between 1 byte and 4 MB.');
    }

    const stored = await privateStorage.writePrivateFile(
      `projects/${project.id}/uploads`,
      safeBaseName,
      buf,
    );
    const docId = crypto.randomUUID();
    const now = new Date().toISOString();

    const record = db.mutate((draft) => {
      const entry = {
        id: docId,
        projectId: project.id,
        fileName: safeBaseName,
        mimeType: body.mimeType,
        category: body.category,
        sizeBytes: stored.sizeBytes,
        sha256: stored.sha256,
        storagePath: stored.storagePath,
        uploadedByUserId: req.authUser!.id,
        uploadedByName: req.authUser!.fullName,
        createdAt: now,
      };
      if (!draft.projectDocuments[project.id]) draft.projectDocuments[project.id] = [];
      draft.projectDocuments[project.id].unshift(entry);
      appendAuditLog(draft, {
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'DOCUMENT_UPLOAD',
        targetType: 'PROJECT_DOCUMENT',
        targetId: docId,
        details: `Uploaded reference document ${safeBaseName} to ${project.code}`,
      });
      const { storagePath: _omit, ...pub } = entry;
      return pub;
    });

    return res.status(201).json({ success: true, data: record });
  }),
);

projectsRouter.get('/:id/documents/:docId/download', asyncHandler(async (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const doc = (db.read().projectDocuments[project.id] ?? []).find(
    (d) => d.id === req.params.docId,
  );
  if (!doc) throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Reference document not found.');
  const intact = await privateStorage.verifyIntegrity(doc.storagePath, doc.sha256);
  if (!intact) {
    throw new AppError(500, 'FILE_INTEGRITY_FAILED', 'Document failed SHA-256 verification.');
  }
  const buf = await privateStorage.readPrivateFile(doc.storagePath);
  res.setHeader('Content-Type', doc.mimeType || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${doc.fileName}"`);
  return res.send(buf);
}));

projectsRouter.delete('/:id/documents/:docId', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const removed = db.mutate((draft) => {
    const list = draft.projectDocuments[project.id] ?? [];
    const idx = list.findIndex((d) => d.id === req.params.docId);
    if (idx === -1) return null;
    const [deleted] = list.splice(idx, 1);
    appendAuditLog(draft, {
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'DOCUMENT_DELETE',
      targetType: 'PROJECT_DOCUMENT',
      targetId: deleted.id,
      details: `Removed reference document ${deleted.fileName} from ${project.code}`,
    });
    return deleted;
  });
  if (!removed) throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Reference document not found.');
  return res.json({ success: true, data: { deletedId: removed.id } });
});
