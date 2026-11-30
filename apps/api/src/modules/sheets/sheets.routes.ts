import crypto from 'node:crypto';
import { Router } from 'express';
import {
  bumpSheetRevisionSchema,
  createDrawingSheetSchema,
  updateDrawingSheetSchema,
} from '@orvexa/shared-schemas';
import type { DrawingSheetRecord } from '@orvexa/shared-types';
import { db } from '../../infrastructure/database/local-store.ts';
import { type AuthenticatedRequest, requireAuth } from '../../common/middleware/auth.middleware.ts';
import { AppError, validateBody } from '../../common/middleware/error.middleware.ts';
import { getAuthorizedProject } from '../projects/projects.routes.ts';

export const sheetsRouter = Router({ mergeParams: true });
sheetsRouter.use(requireAuth);

function nextRevisionCode(current: string): string {
  const m = current.trim().toUpperCase().match(/^R(\d+)$/);
  if (m) return `R${Number(m[1]) + 1}`;
  return `${current}-R1`;
}

sheetsRouter.get('/', (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const state = db.read();
  let list = state.drawingSheets[project.id] ?? [];

  if (list.length === 0) {
    const now = new Date().toISOString();
    const docs = state.drawings[project.id] ?? [];
    const defaultSheet: DrawingSheetRecord = {
      id: crypto.randomUUID(),
      projectId: project.id,
      drawingNumber: '1 OF 1',
      drawingTitle: `${project.name} — Architectural Floor Plans`,
      sheetType: 'FLOOR_PLAN',
      sheetSize: 'A3',
      scale: '1:100',
      revisionCode: 'R0',
      issueDate: now.slice(0, 10),
      companyName: 'ORVEXA Architectural Practice',
      companyAddress: `${project.location}, ${project.district}, ${project.state}`,
      clientName: project.name,
      projectCode: project.code,
      drawnBy: req.authUser!.fullName,
      checkedBy: '',
      approvedBy: '',
      floorLevelsIncluded: docs.length > 0 ? docs.map((d) => d.floorLevel) : [0],
      notes: [
        'All dimensions shall be verified on site prior to construction.',
        'Structural column/beam sizes and reinforcement require qualified structural engineer certification.',
      ],
      revisionHistory: [
        {
          revisionCode: 'R0',
          date: now.slice(0, 10),
          summary: 'Initial issue for review',
          authorName: req.authUser!.fullName,
        },
      ],
      updatedAt: now,
    };

    db.mutate((draft) => {
      draft.drawingSheets[project.id] = [defaultSheet];
    });
    list = [defaultSheet];
  }

  return res.json({ success: true, data: list });
});

sheetsRouter.post('/', validateBody(createDrawingSheetSchema), (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const body = req.body as Omit<DrawingSheetRecord, 'id' | 'projectId' | 'revisionHistory' | 'updatedAt'>;
  const now = new Date().toISOString();

  const sheet: DrawingSheetRecord = {
    id: crypto.randomUUID(),
    projectId: project.id,
    ...body,
    revisionHistory: [
      {
        revisionCode: body.revisionCode,
        date: body.issueDate,
        summary: 'Sheet created',
        authorName: req.authUser!.fullName,
      },
    ],
    updatedAt: now,
  };

  db.mutate((draft) => {
    if (!draft.drawingSheets[project.id]) draft.drawingSheets[project.id] = [];
    draft.drawingSheets[project.id].push(sheet);
    draft.projectRevisions.unshift({
      id: crypto.randomUUID(),
      projectId: project.id,
      summary: `Created drawing sheet ${sheet.drawingNumber} (${sheet.drawingTitle})`,
      actorUserId: req.authUser!.id,
      actorName: req.authUser!.fullName,
      createdAt: now,
    });
  });

  return res.status(201).json({ success: true, data: sheet });
});

sheetsRouter.patch('/:sheetId', validateBody(updateDrawingSheetSchema), (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const patch = req.body as Partial<DrawingSheetRecord>;
  const now = new Date().toISOString();

  const updated = db.mutate((draft) => {
    const sheets = draft.drawingSheets[project.id] ?? [];
    const target = sheets.find((s) => s.id === req.params.sheetId);
    if (!target) return null;
    Object.assign(target, patch, { updatedAt: now });
    return target;
  });

  if (!updated) throw new AppError(404, 'SHEET_NOT_FOUND', 'Drawing sheet not found.');
  return res.json({ success: true, data: updated });
});

sheetsRouter.post('/:sheetId/revisions', validateBody(bumpSheetRevisionSchema), (req: AuthenticatedRequest, res) => {
  const project = getAuthorizedProject(req, String(req.params.id));
  const body = req.body as { revisionCode?: string; summary: string; issueDate?: string };
  const now = new Date().toISOString();

  const updated = db.mutate((draft) => {
    const sheets = draft.drawingSheets[project.id] ?? [];
    const target = sheets.find((s) => s.id === req.params.sheetId);
    if (!target) return null;

    const newRev = (body.revisionCode || nextRevisionCode(target.revisionCode)).toUpperCase();
    const issueDate = body.issueDate || now.slice(0, 10);
    target.revisionCode = newRev;
    target.issueDate = issueDate;
    target.updatedAt = now;
    target.revisionHistory.unshift({
      revisionCode: newRev,
      date: issueDate,
      summary: body.summary,
      authorName: req.authUser!.fullName,
    });

    draft.projectRevisions.unshift({
      id: crypto.randomUUID(),
      projectId: project.id,
      summary: `Sheet ${target.drawingNumber} revised to ${newRev}: ${body.summary}`,
      actorUserId: req.authUser!.id,
      actorName: req.authUser!.fullName,
      createdAt: now,
    });

    return target;
  });

  if (!updated) throw new AppError(404, 'SHEET_NOT_FOUND', 'Drawing sheet not found.');
  return res.json({ success: true, data: updated });
});
