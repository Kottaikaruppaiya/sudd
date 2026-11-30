import crypto from 'node:crypto';
import { Router } from 'express';
import { createUserSchema, updateUserSchema, updateUserStatusSchema } from '@orvexa/shared-schemas';
import { db } from '../../infrastructure/database/local-store.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requirePermission,
} from '../../common/middleware/auth.middleware.ts';
import { AppError, validateBody } from '../../common/middleware/error.middleware.ts';
import { getPermissionsForRole, hashPassword } from '../auth/auth.crypto.ts';

export const usersRouter = Router();

usersRouter.use(requireAuth);

function mapUserPublic(u: ReturnType<typeof db.read>['users'][number]) {
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    role: u.role,
    isActive: u.isActive,
    permissions: getPermissionsForRole(u.role),
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
    lastLoginAt: u.lastLoginAt,
  };
}

usersRouter.get('/', requirePermission('users:read'), (_req, res) => {
  const users = db.read().users.map(mapUserPublic);
  return res.json({ success: true, data: users });
});

usersRouter.get('/assignable-admins', (_req, res) => {
  const admins = db
    .read()
    .users.filter((u) => u.isActive && (u.role === 'ADMIN' || u.role === 'SUPER_ADMIN'))
    .map((u) => ({ id: u.id, fullName: u.fullName, email: u.email, role: u.role }));
  return res.json({ success: true, data: admins });
});

usersRouter.get('/password-resets', requirePermission('users:update'), (_req, res) => {
  const nowIso = new Date().toISOString();
  const usersById = new Map(db.read().users.map((u) => [u.id, u]));
  const items = db
    .read()
    .passwordResets.filter((r) => r.expiresAt >= nowIso)
    .map((r) => ({
      id: r.id,
      userId: r.userId,
      email: r.email,
      fullName: usersById.get(r.userId)?.fullName ?? r.email,
      expiresAt: r.expiresAt,
      createdAt: r.createdAt,
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return res.json({ success: true, data: items });
});

usersRouter.delete('/password-resets/:resetId', requirePermission('users:update'), (req, res) => {
  const existed = db.mutate((draft) => {
    const idx = draft.passwordResets.findIndex((r) => r.id === req.params.resetId);
    if (idx === -1) return false;
    draft.passwordResets.splice(idx, 1);
    return true;
  });
  if (!existed) throw new AppError(404, 'RESET_REQUEST_NOT_FOUND', 'Password reset request not found.');
  return res.json({ success: true, data: { deleted: true } });
});

usersRouter.post(
  '/',
  requirePermission('users:create'),
  validateBody(createUserSchema),
  (req, res) => {
    const { email, fullName, password, role } = req.body as {
      email: string;
      fullName: string;
      password: string;
      role: 'ADMIN';
    };

    const exists = db.read().users.some((u) => u.email.toLowerCase() === email.toLowerCase());
    if (exists) {
      throw new AppError(409, 'EMAIL_EXISTS', 'A user with this email already exists.');
    }

    const now = new Date().toISOString();
    const newUser = db.mutate((draft) => {
      const record = {
        id: crypto.randomUUID(),
        email: email.toLowerCase(),
        fullName,
        passwordHash: hashPassword(password),
        role,
        isActive: true,
        createdAt: now,
        updatedAt: now,
        lastLoginAt: null,
      };
      draft.users.push(record);
      return record;
    });

    return res.status(201).json({ success: true, data: mapUserPublic(newUser) });
  },
);

usersRouter.get('/:id', requirePermission('users:read'), (req, res) => {
  const user = db.read().users.find((u) => u.id === req.params.id);
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
  return res.json({ success: true, data: mapUserPublic(user) });
});

usersRouter.patch(
  '/:id',
  requirePermission('users:update'),
  validateBody(updateUserSchema),
  (req, res) => {
    const { fullName, password } = req.body as { fullName?: string; password?: string };
    const updated = db.mutate((draft) => {
      const target = draft.users.find((u) => u.id === req.params.id);
      if (!target) return null;
      if (fullName) target.fullName = fullName;
      if (password) {
        target.passwordHash = hashPassword(password);
        draft.passwordResets = draft.passwordResets.filter((r) => r.userId !== target.id);
      }
      target.updatedAt = new Date().toISOString();
      return target;
    });
    if (!updated) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
    return res.json({ success: true, data: mapUserPublic(updated) });
  },
);

usersRouter.patch(
  '/:id/status',
  requirePermission('users:toggle_status'),
  validateBody(updateUserStatusSchema),
  (req: AuthenticatedRequest, res) => {
    const { isActive } = req.body as { isActive: boolean };
    const target = db.read().users.find((u) => u.id === req.params.id);
    if (!target) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
    if (target.role === 'SUPER_ADMIN') {
      throw new AppError(400, 'CANNOT_DEACTIVATE_SUPER_ADMIN', 'Super Admin account cannot be deactivated.');
    }

    const updated = db.mutate((draft) => {
      const u = draft.users.find((x) => x.id === req.params.id)!;
      u.isActive = isActive;
      u.updatedAt = new Date().toISOString();
      return u;
    });

    return res.json({ success: true, data: mapUserPublic(updated) });
  },
);
