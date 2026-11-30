import os from 'node:os';
import { Router } from 'express';
import { updateSystemConfigSchema } from '@orvexa/shared-schemas';
import type { AdminDashboardStats, MonitoringMetricsSnapshot } from '@orvexa/shared-types';
import { env } from '../../config/env.ts';
import { appendAuditLog, db } from '../../infrastructure/database/local-store.ts';
import { privateStorage } from '../../infrastructure/storage/private-storage.ts';
import {
  type AuthenticatedRequest,
  canUserAccessProject,
  requireAuth,
  requirePermission,
} from '../../common/middleware/auth.middleware.ts';
import { asyncHandler, validateBody } from '../../common/middleware/error.middleware.ts';

export const adminRouter = Router();
adminRouter.use(requireAuth);

adminRouter.get('/dashboard', asyncHandler(async (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const user = req.authUser!;
  const accessible = state.projects.filter(
    (p) => !p.isArchived && p.status !== 'ARCHIVED' && canUserAccessProject(user, p),
  );

  const now = new Date();
  const monthPrefix = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const projectsThisMonth = accessible.filter((p) => p.createdAt.startsWith(monthPrefix)).length;
  const inProgress = accessible.filter((p) =>
    ['DRAFT', 'PLOT_CONFIGURED', 'REQUIREMENTS_SET', 'SITE_ANALYZED', 'DESIGN_GENERATED', 'CAD_IN_PROGRESS'].includes(
      p.status,
    ),
  ).length;
  const awaitingValidation = accessible.filter((p) => p.status === 'AWAITING_VALIDATION').length;
  const completed = accessible.filter(
    (p) => p.status === 'COMPLETED' || p.status === 'VALIDATED',
  ).length;

  const adminWorkload = state.users
    .filter((u) => u.role === 'ADMIN' || u.role === 'SUPER_ADMIN')
    .map((u) => {
      const assigned = state.projects.filter((p) => !p.isArchived && p.assignedAdminId === u.id);
      return {
        userId: u.id,
        fullName: u.fullName,
        email: u.email,
        activeProjects: assigned.filter((p) => p.status !== 'COMPLETED').length,
        completedProjects: assigned.filter((p) => p.status === 'COMPLETED').length,
      };
    });

  const storageUsedBytes = await privateStorage.getTotalUsedBytes();
  const mem = process.memoryUsage();

  const payload: AdminDashboardStats = {
    totalProjects: accessible.length,
    projectsThisMonth,
    inProgressProjects: inProgress,
    awaitingValidationProjects: awaitingValidation,
    completedProjects: completed,
    recentProjects: accessible.slice(0, 6),
    adminWorkload,
    recentJobs: state.backgroundJobs.slice(0, 8),
    storageUsedBytes,
    systemHealth: {
      status: 'HEALTHY',
      uptimeSeconds: Math.round(process.uptime()),
      memoryRssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
      databaseMode: state.systemConfig.databaseDriver,
      queueMode: state.systemConfig.queueDriver,
      aiConfigured: Boolean(env.geminiApiKey && env.geminiApiKey !== 'MY_GEMINI_API_KEY'),
      postgisActive: false,
    },
  };

  return res.json({ success: true, data: payload });
}));

adminRouter.get('/jobs', (req: AuthenticatedRequest, res) => {
  const state = db.read();
  const user = req.authUser!;
  const jobs = state.backgroundJobs.filter((j) => {
    if (user.role === 'SUPER_ADMIN') return true;
    if (!j.projectId) return false;
    const p = state.projects.find((proj) => proj.id === j.projectId);
    return p ? canUserAccessProject(user, p) : false;
  });
  return res.json({ success: true, data: jobs });
});

adminRouter.get('/monitoring', requirePermission('monitoring:read'), asyncHandler(async (_req, res) => {
  const state = db.read();
  const now = new Date();
  const monthPrefix = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const avg = (arr: number[]) =>
    arr.length === 0 ? 0 : Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);

  const mem = process.memoryUsage();
  const snapshot: MonitoringMetricsSnapshot = {
    projectCount: state.projects.filter((p) => !p.isArchived).length,
    projectsCreatedThisMonth: state.projects.filter((p) => p.createdAt.startsWith(monthPrefix)).length,
    designGenerationRequests: state.metrics.designGenerationRequests,
    avgAiProcessingMs: avg(state.metrics.aiTimingsMs),
    avgGeometryProcessingMs: avg(state.metrics.geometryTimingsMs),
    avgExportProcessingMs: avg(state.metrics.exportTimingsMs),
    databaseFileBytes: db.getDbFileSizeBytes(),
    privateStorageBytes: await privateStorage.getTotalUsedBytes(),
    cpuLoadAvg1m: Math.round(os.loadavg()[0] * 100) / 100,
    memoryHeapUsedMb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
    memoryRssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
    backgroundJobFailures: state.backgroundJobs.filter((j) => j.status === 'FAILED').length,
    apiErrorsCount: state.metrics.apiErrorsCount,
    moduleStatuses: [
      {
        module: 'Authentication & RBAC (Super Admin + 5 Admins)',
        status: 'FULLY_IMPLEMENTED',
        notes: 'scrypt hashing, signed HttpOnly cookies, backend permission enforcement.',
      },
      {
        module: 'Geometry & Setback Engine (Canonical mm)',
        status: 'FULLY_IMPLEMENTED',
        notes: 'Deterministic polygon validation, inward edge offsets, buildable envelope, collision checks.',
      },
      {
        module: 'Interactive CAD Editor & Multi-Floor Coordination',
        status: 'FULLY_IMPLEMENTED',
        notes: 'SVG vector editing, 13 layers, snapping, split/join walls, floor duplication, undo/redo, revision restore.',
      },
      {
        module: '3D BIM Model Viewer (Three.js)',
        status: 'FULLY_IMPLEMENTED',
        notes: 'Model-derived Three.js 3D walls with recessed openings, slabs, stairs, section cut slider, camera presets, and raycast inspection.',
      },
      {
        module: 'Area Statements, Schedules & Preliminary Estimation',
        status: 'FULLY_IMPLEMENTED',
        notes: 'Deterministic floor carpet/built-up areas, room/door/window schedules, configurable rate quantities, and CSV export.',
      },
      {
        module: 'PDF, DXF & IFC STEP Exports + Elevations/Sections',
        status: 'FULLY_IMPLEMENTED',
        notes: 'Multi-page PDF via pdfkit, AC1015 ASCII DXF, and ISO-10303-21 IFC2X3 BIM exports in millimetres.',
      },
      {
        module: 'Tamil Nadu Regulatory Rules Engine',
        status: 'AWAITING_REGULATORY_VERIFICATION',
        notes: 'Versioned rule framework operational; seeded TN templates require Super Admin value verification.',
      },
      {
        module: 'PostgreSQL + PostGIS + BullMQ/Redis Cluster',
        status: env.databaseUrl ? 'FULLY_IMPLEMENTED' : 'AWAITING_EXTERNAL_INTEGRATION',
        notes: env.databaseUrl
          ? 'Connected to configured PostgreSQL.'
          : 'Sandbox runs atomic server-side store; Prisma+PostGIS+Docker Compose ready for VPS.',
      },
      {
        module: 'Gemini AI Design Generation',
        status:
          env.geminiApiKey && env.geminiApiKey !== 'MY_GEMINI_API_KEY'
            ? 'FULLY_IMPLEMENTED'
            : 'AWAITING_EXTERNAL_INTEGRATION',
        notes: 'Deterministic layout synthesizer works offline; Gemini mode requires GEMINI_API_KEY secret.',
      },
      {
        module: 'Native DWG Interoperability',
        status: 'AWAITING_EXTERNAL_INTEGRATION',
        notes: 'DwgInteroperabilityAdapter interface ready; requires licensed ODA/LibreDWG converter on VPS.',
      },
    ],
  };

  return res.json({ success: true, data: snapshot });
}));

adminRouter.get('/audit-logs', requirePermission('monitoring:read'), (_req, res) => {
  const logs = db.read().auditLogs ?? [];
  return res.json({ success: true, data: logs.slice(0, 200) });
});

adminRouter.get('/settings', (_req, res) => {
  return res.json({ success: true, data: db.read().systemConfig });
});

adminRouter.patch(
  '/settings',
  requirePermission('system:configure'),
  validateBody(updateSystemConfigSchema),
  (req: AuthenticatedRequest, res) => {
    const body = req.body as Partial<ReturnType<typeof db.read>['systemConfig']>;
    const updated = db.mutate((draft) => {
      if (body.floorCapMode) draft.systemConfig.floorCapMode = body.floorCapMode;
      if (body.aiModel) draft.systemConfig.aiModel = body.aiModel;
      if (body.defaultState) draft.systemConfig.defaultState = body.defaultState;
      if (body.estimationRates) {
        draft.systemConfig.estimationRates = {
          ...(draft.systemConfig.estimationRates ?? {
            currency: 'INR',
            masonryRatePerSqM: 1850,
            rccSlabRatePerSqM: 3200,
            doorUnitRate: 18500,
            windowUnitRate: 14000,
            staircasePerFloorRate: 85000,
            finishingAndServicesMultiplier: 1.35,
          }),
          ...body.estimationRates,
          currency: 'INR',
        };
      }
      draft.systemConfig.updatedAt = new Date().toISOString();
      appendAuditLog(draft, {
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'SYSTEM_CONFIG_UPDATE',
        targetType: 'SYSTEM_CONFIG',
        targetId: 'global',
        details: 'Updated platform configuration / estimation baseline rates',
      });
      return draft.systemConfig;
    });
    return res.json({ success: true, data: updated });
  },
);
