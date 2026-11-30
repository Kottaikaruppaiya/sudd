import crypto from 'node:crypto';
import { Router } from 'express';
import { exportRequestSchema } from '@orvexa/shared-schemas';
import {
  serializeDrawingsToDxf,
  serializeDrawingsToIfc,
  validateDrawingPackageForExport,
} from '@orvexa/drawing-core';
import { appendAuditLog, db } from '../../infrastructure/database/local-store.ts';
import { privateStorage } from '../../infrastructure/storage/private-storage.ts';
import { runTrackedJob } from '../../infrastructure/queue/job-queue.ts';
import {
  type AuthenticatedRequest,
  canUserAccessProject,
  requireAuth,
} from '../../common/middleware/auth.middleware.ts';
import { AppError, asyncHandler, validateBody } from '../../common/middleware/error.middleware.ts';
import { getAuthorizedProject } from '../projects/projects.routes.ts';
import { evaluateFullProjectValidation } from '../validation/validation.routes.ts';
import { dwgAdapter } from './dwg-adapter.interface.ts';
import { generateArchitecturalPdfBuffer } from './pdf-generator.ts';

export const projectExportsRouter = Router({ mergeParams: true });
projectExportsRouter.use(requireAuth);

projectExportsRouter.get('/', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const files = db
    .read()
    .files.filter((f) => f.projectId === project.id)
    .map(({ storagePath: _omit, ...publicMeta }) => publicMeta);
  return res.json({ success: true, data: files });
});

projectExportsRouter.post(
  '/pdf',
  validateBody(exportRequestSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const project = getAuthorizedProject(req, String(req.params.id));
    const { packageScope, floorLevel } = req.body as {
      packageScope: string;
      floorLevel?: number;
    };

    const { job, output } = await runTrackedJob(project.id, 'EXPORT_PDF', async (updateProgress) => {
      const startMs = Date.now();
      const state = db.read();
      const plot = state.plots[project.id] ?? null;
      let drawings = state.drawings[project.id] ?? [];
      if (packageScope === 'FLOOR_PLAN_ONLY' && floorLevel !== undefined) {
        drawings = drawings.filter((d) => d.floorLevel === floorLevel);
      }
      const validation = plot ? evaluateFullProjectValidation(project.id) : null;
      updateProgress(45);

      const pdfBuffer = await generateArchitecturalPdfBuffer({
        project,
        plot,
        drawings,
        validation,
        packageScope,
      });

      const fileName = `${project.code}-${packageScope.toLowerCase()}.pdf`;
      const stored = await privateStorage.writePrivateFile('exports', fileName, pdfBuffer);
      const fileId = crypto.randomUUID();
      const now = new Date().toISOString();
      const fileEntry = {
        id: fileId,
        projectId: project.id,
        format: 'PDF' as const,
        packageScope,
        fileName,
        mimeType: 'application/pdf',
        sizeBytes: stored.sizeBytes,
        sha256: stored.sha256,
        storagePath: stored.storagePath,
        drawingVersionNumber: drawings[0]?.versionNumber ?? 1,
        createdByUserId: req.authUser!.id,
        createdAt: now,
      };

      const duration = Date.now() - startMs;
      db.mutate((draft) => {
        draft.files.unshift(fileEntry);
        draft.metrics.exportTimingsMs.push(duration);
        appendAuditLog(draft, {
          actorUserId: req.authUser!.id,
          actorEmail: req.authUser!.email,
          actorRole: req.authUser!.role,
          action: 'EXPORT_PDF',
          targetType: 'FILE',
          targetId: fileId,
          details: `Exported PDF (${packageScope}) for ${project.code}`,
        });
      });

      const { storagePath: _omit, ...publicMeta } = fileEntry;
      return { resultRefId: fileId, output: publicMeta };
    });

    return res.status(201).json({ success: true, data: { job, file: output } });
  }),
);

projectExportsRouter.post(
  '/dxf',
  validateBody(exportRequestSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const project = getAuthorizedProject(req, String(req.params.id));
    const { packageScope } = req.body as { packageScope: string };

    const { job, output } = await runTrackedJob(project.id, 'EXPORT_DXF', async (updateProgress) => {
      const startMs = Date.now();
      const state = db.read();
      const plot = state.plots[project.id] ?? null;
      const drawings = state.drawings[project.id] ?? [];
      const check = validateDrawingPackageForExport(drawings, plot?.verticesMm ?? []);
      if (!check.valid) {
        throw new AppError(400, 'EXPORT_VALIDATION_FAILED', check.errors.join(' '));
      }

      const validation = plot ? evaluateFullProjectValidation(project.id) : null;
      updateProgress(50);

      const dxfContent = serializeDrawingsToDxf(
        drawings,
        plot?.verticesMm ?? [],
        validation?.buildableEnvelopeMm ?? [],
      );

      const fileName = `${project.code}-cad-r2000.dxf`;
      const stored = await privateStorage.writePrivateFile('exports', fileName, dxfContent);
      const fileId = crypto.randomUUID();
      const now = new Date().toISOString();
      const fileEntry = {
        id: fileId,
        projectId: project.id,
        format: 'DXF' as const,
        packageScope,
        fileName,
        mimeType: 'application/dxf',
        sizeBytes: stored.sizeBytes,
        sha256: stored.sha256,
        storagePath: stored.storagePath,
        drawingVersionNumber: drawings[0]?.versionNumber ?? 1,
        createdByUserId: req.authUser!.id,
        createdAt: now,
      };

      const duration = Date.now() - startMs;
      db.mutate((draft) => {
        draft.files.unshift(fileEntry);
        draft.metrics.exportTimingsMs.push(duration);
        appendAuditLog(draft, {
          actorUserId: req.authUser!.id,
          actorEmail: req.authUser!.email,
          actorRole: req.authUser!.role,
          action: 'EXPORT_DXF',
          targetType: 'FILE',
          targetId: fileId,
          details: `Exported AutoCAD DXF (${packageScope}) for ${project.code}`,
        });
      });

      const { storagePath: _omit, ...publicMeta } = fileEntry;
      return { resultRefId: fileId, output: publicMeta };
    });

    return res.status(201).json({ success: true, data: { job, file: output } });
  }),
);

projectExportsRouter.post(
  '/ifc',
  validateBody(exportRequestSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const project = getAuthorizedProject(req, String(req.params.id));
    const { packageScope } = req.body as { packageScope: string };

    const { job, output } = await runTrackedJob(project.id, 'EXPORT_IFC', async (updateProgress) => {
      const startMs = Date.now();
      const state = db.read();
      const plot = state.plots[project.id] ?? null;
      const drawings = state.drawings[project.id] ?? [];
      const check = validateDrawingPackageForExport(drawings, plot?.verticesMm ?? []);
      if (!check.valid) {
        throw new AppError(400, 'EXPORT_VALIDATION_FAILED', check.errors.join(' '));
      }
      updateProgress(50);

      const ifcContent = serializeDrawingsToIfc({
        projectName: project.name,
        projectCode: project.code,
        location: `${project.location}, ${project.district}, ${project.state}`,
        drawings,
        plot,
      });

      const fileName = `${project.code}-bim-ifc2x3.ifc`;
      const stored = await privateStorage.writePrivateFile('exports', fileName, ifcContent);
      const fileId = crypto.randomUUID();
      const now = new Date().toISOString();
      const fileEntry = {
        id: fileId,
        projectId: project.id,
        format: 'IFC' as const,
        packageScope,
        fileName,
        mimeType: 'application/x-step',
        sizeBytes: stored.sizeBytes,
        sha256: stored.sha256,
        storagePath: stored.storagePath,
        drawingVersionNumber: drawings[0]?.versionNumber ?? 1,
        createdByUserId: req.authUser!.id,
        createdAt: now,
      };

      const duration = Date.now() - startMs;
      db.mutate((draft) => {
        draft.files.unshift(fileEntry);
        draft.metrics.exportTimingsMs.push(duration);
        appendAuditLog(draft, {
          actorUserId: req.authUser!.id,
          actorEmail: req.authUser!.email,
          actorRole: req.authUser!.role,
          action: 'EXPORT_IFC',
          targetType: 'FILE',
          targetId: fileId,
          details: `Exported IFC2X3 BIM model for ${project.code}`,
        });
      });

      const { storagePath: _omit, ...publicMeta } = fileEntry;
      return { resultRefId: fileId, output: publicMeta };
    });

    return res.status(201).json({ success: true, data: { job, file: output } });
  }),
);

projectExportsRouter.get('/dwg-status', asyncHandler(async (req: AuthenticatedRequest, res) => {
  getAuthorizedProject(req, String(req.params.id));
  const result = await dwgAdapter.convertDxfToDwg('');
  return res.json({ success: true, data: result });
}));

projectExportsRouter.post('/dwg', asyncHandler(async (req: AuthenticatedRequest, res) => {
  getAuthorizedProject(req, String(req.params.id));
  const result = await dwgAdapter.convertDxfToDwg('');
  return res.status(501).json({
    success: false,
    error: {
      code: 'DWG_ADAPTER_AWAITING_INTEGRATION',
      message: result.message,
      details: result,
    },
  });
}));

export const globalExportsRouter = Router();
globalExportsRouter.use(requireAuth);

globalExportsRouter.get('/:jobId', (req: AuthenticatedRequest, res) => {
  const job = db.read().backgroundJobs.find((j) => j.id === req.params.jobId);
  if (!job) throw new AppError(404, 'JOB_NOT_FOUND', 'Export job not found.');
  if (job.projectId) {
    const project = db.read().projects.find((p) => p.id === job.projectId);
    if (project && !canUserAccessProject(req.authUser!, project)) {
      throw new AppError(403, 'FORBIDDEN', 'Unauthorized to access this job.');
    }
  }
  return res.json({ success: true, data: job });
});

globalExportsRouter.get('/files/:fileId/download', asyncHandler(async (req: AuthenticatedRequest, res) => {
  const file = db.read().files.find((f) => f.id === req.params.fileId);
  if (!file) throw new AppError(404, 'FILE_NOT_FOUND', 'File not found.');

  const project = db.read().projects.find((p) => p.id === file.projectId);
  if (!project || !canUserAccessProject(req.authUser!, project)) {
    throw new AppError(403, 'FILE_FORBIDDEN', 'You do not have access to download this file.');
  }

  const intact = await privateStorage.verifyIntegrity(file.storagePath, file.sha256);
  if (!intact) {
    throw new AppError(500, 'FILE_INTEGRITY_FAILED', 'Stored file failed SHA-256 integrity check.');
  }

  const buf = await privateStorage.readPrivateFile(file.storagePath);
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
  return res.send(buf);
}));
