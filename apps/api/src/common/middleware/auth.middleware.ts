import type { NextFunction, Request, Response } from 'express';
import type { PermissionKey, ProjectRecord, UserPublic } from '@orvexa/shared-types';
import { env } from '../../config/env.ts';
import { db } from '../../infrastructure/database/local-store.ts';
import { getPermissionsForRole, verifySessionToken } from '../../modules/auth/auth.crypto.ts';

export interface AuthenticatedRequest extends Request {
  authUser?: UserPublic;
}

export const SESSION_COOKIE_NAME = 'orvexa_session';

function resolveSessionUser(req: AuthenticatedRequest): {
  status: number;
  code: string;
  message: string;
} | null {
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;

  const token = cookieToken || bearerToken;
  if (!token) {
    return { status: 401, code: 'UNAUTHORIZED', message: 'Authentication required.' };
  }

  const payload = verifySessionToken(token, env.sessionSecret);
  if (!payload) {
    return { status: 401, code: 'INVALID_SESSION', message: 'Session is invalid or expired.' };
  }

  const user = db.read().users.find((u) => u.id === payload.sub);
  if (!user || !user.isActive) {
    return { status: 403, code: 'ACCOUNT_DISABLED', message: 'User account is inactive or missing.' };
  }

  req.authUser = {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    isActive: user.isActive,
    permissions: getPermissionsForRole(user.role),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: user.lastLoginAt,
  };
  return null;
}

export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction) {
  resolveSessionUser(req);
  next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const err = resolveSessionUser(req);
  if (err) {
    return res.status(err.status).json({
      success: false,
      error: { code: err.code, message: err.message },
    });
  }
  next();
}

export function requirePermission(permission: PermissionKey) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
      });
    }
    if (!req.authUser.permissions.includes(permission)) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: `Missing required permission: ${permission}`,
        },
      });
    }
    next();
  };
}

export function canUserAccessProject(user: UserPublic, project: ProjectRecord): boolean {
  if (user.role === 'SUPER_ADMIN') return true;
  return project.assignedAdminId === user.id || project.createdByUserId === user.id;
}
