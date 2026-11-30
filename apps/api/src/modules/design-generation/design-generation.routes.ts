import crypto from 'node:crypto';
import { Router } from 'express';
import { generateDesignsSchema } from '@orvexa/shared-schemas';
import { db } from '../../infrastructure/database/local-store.ts';
import { runTrackedJob } from '../../infrastructure/queue/job-queue.ts';
import { type AuthenticatedRequest, requireAuth } from '../../common/middleware/auth.middleware.ts';
import { AppError, asyncHandler, validateBody } from '../../common/middleware/error.middleware.ts';
import { getAuthorizedProject } from '../projects/projects.routes.ts';
import { runDesignGenerationPipeline } from './orchestration/generation-pipeline.ts';

export const designsRouter = Router({ mergeParams: true });
designsRouter.use(requireAuth);

designsRouter.get('/', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const list = db.read().designs[project.id] ?? [];
  return res.json({ success: true, data: list });
});

designsRouter.post(
  '/generate',
  validateBody(generateDesignsSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const project = getAuthorizedProject(req, String(req.params.id));
    const body = req.body as {
      mode: 'AI_WITH_VALIDATION' | 'DETERMINISTIC_PACKING';
      requestedCount: number;
      promptInstructions?: string;
    };

    const { job, output } = await runTrackedJob(project.id, 'AI_DESIGN_GENERATION', async (updateProgress) => {
      const result = await runDesignGenerationPipeline({
        projectId: project.id,
        mode: body.mode,
        requestedCount: body.requestedCount,
        promptInstructions: body.promptInstructions,
        updateProgress,
      });
      return { output: result };
    });

    return res.json({
      success: true,
      data: {
        job,
        alternatives: output.alternatives,
        rejectedCount: output.rejectedCount,
        rejectionReasons: output.rejectionReasons,
      },
    });
  }),
);

designsRouter.get('/:designId', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const design = (db.read().designs[project.id] ?? []).find((d) => d.id === req.params.designId);
  if (!design) throw new AppError(404, 'DESIGN_NOT_FOUND', 'Design alternative not found.');
  return res.json({ success: true, data: design });
});

designsRouter.post('/:designId/select', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const alternatives = db.read().designs[project.id] ?? [];
  const chosen = alternatives.find((d) => d.id === req.params.designId);
  if (!chosen) throw new AppError(404, 'DESIGN_NOT_FOUND', 'Design alternative not found.');

  const now = new Date().toISOString();
  const clonedDrawings = structuredClone(chosen.floorDrawings).map((doc) => ({
    ...doc,
    updatedAt: now,
  }));

  db.mutate((draft) => {
    for (const alt of draft.designs[project.id] ?? []) {
      alt.isSelected = alt.id === chosen.id;
    }
    draft.drawings[project.id] = clonedDrawings;
    for (const doc of clonedDrawings) {
      draft.drawingVersions[doc.id] = [
        {
          id: crypto.randomUUID(),
          drawingId: doc.id,
          projectId: project.id,
          versionNumber: 1,
          commitMessage: `Initial CAD baseline from "${chosen.title}"`,
          createdByUserId: req.authUser!.id,
          createdByName: req.authUser!.fullName,
          createdAt: now,
          snapshot: structuredClone(doc),
        },
      ];
    }
    const p = draft.projects.find((x) => x.id === project.id)!;
    p.selectedDesignId = chosen.id;
    p.status = 'CAD_IN_PROGRESS';
    p.updatedAt = now;

    draft.projectRevisions.unshift({
      id: crypto.randomUUID(),
      projectId: project.id,
      summary: `Selected design "${chosen.title}" for CAD editing`,
      actorUserId: req.authUser!.id,
      actorName: req.authUser!.fullName,
      createdAt: now,
    });
  });

  return res.json({
    success: true,
    data: {
      selectedDesignId: chosen.id,
      drawings: clonedDrawings,
    },
  });
});
