import { Router } from 'express';
import { computeSiteAnalysis } from '@orvexa/design-contracts';
import { db } from '../../infrastructure/database/local-store.ts';
import { type AuthenticatedRequest, requireAuth } from '../../common/middleware/auth.middleware.ts';
import { AppError } from '../../common/middleware/error.middleware.ts';
import { getAuthorizedProject } from '../projects/projects.routes.ts';

export const siteAnalysisRouter = Router({ mergeParams: true });
siteAnalysisRouter.use(requireAuth);

siteAnalysisRouter.get('/', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const result = db.read().siteAnalyses[project.id] ?? null;
  return res.json({ success: true, data: result });
});

siteAnalysisRouter.post('/', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const state = db.read();
  const plot = state.plots[project.id];
  if (!plot) {
    throw new AppError(400, 'PLOT_REQUIRED', 'Configure plot boundaries before running site analysis.');
  }
  const drawings = state.drawings[project.id] ?? [];
  const result = computeSiteAnalysis(project.id, plot, drawings);

  db.mutate((draft) => {
    draft.siteAnalyses[project.id] = result;
    const p = draft.projects.find((x) => x.id === project.id);
    if (p) {
      if (p.status === 'REQUIREMENTS_SET' || p.status === 'PLOT_CONFIGURED') {
        p.status = 'SITE_ANALYZED';
      }
      p.updatedAt = new Date().toISOString();
    }
  });

  return res.json({ success: true, data: result });
});
