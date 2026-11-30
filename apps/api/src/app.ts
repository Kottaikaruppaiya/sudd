import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { errorHandler } from './common/middleware/error.middleware.ts';
import { authRouter } from './modules/auth/auth.routes.ts';
import { usersRouter } from './modules/users/users.routes.ts';
import { projectsRouter } from './modules/projects/projects.routes.ts';
import { plotsRouter } from './modules/plots/plots.routes.ts';
import { requirementsRouter } from './modules/requirements/requirements.routes.ts';
import { siteAnalysisRouter } from './modules/site-analysis/site-analysis.routes.ts';
import { regulationsRouter } from './modules/regulations/regulations.routes.ts';
import { designsRouter } from './modules/design-generation/design-generation.routes.ts';
import { validationRouter } from './modules/validation/validation.routes.ts';
import { cadRouter } from './modules/cad/cad.routes.ts';
import { globalExportsRouter, projectExportsRouter } from './modules/exports/exports.routes.ts';
import { importsRouter } from './modules/imports/imports.routes.ts';
import { sheetsRouter } from './modules/sheets/sheets.routes.ts';
import { adminRouter } from './modules/admin/admin.routes.ts';
import { openApiDocument } from './openapi/openapi.spec.ts';
import { db } from './infrastructure/database/local-store.ts';

export function createApiApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '5mb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.use('/api/v1', apiLimiter);

  app.get('/api/v1/health', (_req, res) => {
    const cfg = db.read().systemConfig;
    res.json({
      success: true,
      data: {
        status: 'ok',
        service: 'orvexa-architect-api',
        databaseDriver: cfg.databaseDriver,
        queueDriver: cfg.queueDriver,
        timestamp: new Date().toISOString(),
      },
    });
  });

  app.get('/api/v1/openapi.json', (_req, res) => {
    res.json(openApiDocument);
  });

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/users', usersRouter);
  app.use('/api/v1/projects', projectsRouter);
  app.use('/api/v1/projects/:id/imports', importsRouter);
  app.use('/api/v1/projects/:id/sheets', sheetsRouter);
  app.use('/api/v1/projects/:id/plot', plotsRouter);
  app.use('/api/v1/projects/:id/requirements', requirementsRouter);
  app.use('/api/v1/projects/:id/site-analysis', siteAnalysisRouter);
  app.use('/api/v1/projects/:id/designs', designsRouter);
  app.use('/api/v1/projects/:id', validationRouter);
  app.use('/api/v1/projects/:id', cadRouter);
  app.use('/api/v1/projects/:id/exports', projectExportsRouter);
  app.use('/api/v1/exports', globalExportsRouter);
  app.use('/api/v1/regulations', regulationsRouter);
  app.use('/api/v1/admin', adminRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'API endpoint not found.' },
    });
  });

  app.use(errorHandler);
  return app;
}
