import crypto from 'node:crypto';
import { Router } from 'express';
import { forgotPasswordSchema, loginSchema } from '@orvexa/shared-schemas';
import { env } from '../../config/env.ts';
import { appendAuditLog, db } from '../../infrastructure/database/local-store.ts';
import {
  type AuthenticatedRequest,
  SESSION_COOKIE_NAME,
  optionalAuth,
  requireAuth,
} from '../../common/middleware/auth.middleware.ts';
import { AppError, validateBody } from '../../common/middleware/error.middleware.ts';
import { getPermissionsForRole, signSessionToken, verifyPassword } from './auth.crypto.ts';

export const authRouter = Router();

authRouter.post('/login', validateBody(loginSchema), (req, res) => {
  const { email, password } = req.body as { email: string; password: string };
  const user = db.read().users.find((u) => u.email.toLowerCase() === email.toLowerCase());

  if (!user || !verifyPassword(password, user.passwordHash)) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }
  if (!user.isActive) {
    throw new AppError(403, 'ACCOUNT_INACTIVE', 'Your account has been deactivated by Super Admin.');
  }

  const now = new Date().toISOString();
  db.mutate((draft) => {
    const target = draft.users.find((u) => u.id === user.id);
    if (target) target.lastLoginAt = now;
    appendAuditLog(draft, {
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'AUTH_LOGIN',
      targetType: 'USER',
      targetId: user.id,
      details: `Authenticated session established for ${user.fullName}`,
    });
  });

  const { token, expiresAt } = signSessionToken(
    user.id,
    user.role,
    env.sessionSecret,
    env.sessionTtlHours,
  );

  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    env.nodeEnv === 'production';

  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
    maxAge: env.sessionTtlHours * 3600 * 1000,
    path: '/',
  });

  return res.json({
    success: true,
    data: {
      token,
      expiresAt,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        isActive: user.isActive,
        permissions: getPermissionsForRole(user.role),
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
        lastLoginAt: now,
      },
    },
  });
});

authRouter.post('/logout', (req, res) => {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    env.nodeEnv === 'production';
  res.clearCookie(SESSION_COOKIE_NAME, {
    path: '/',
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
  });
  return res.json({ success: true, data: { loggedOut: true } });
});

authRouter.get('/session', optionalAuth, (req: AuthenticatedRequest, res) => {
  return res.json({ success: true, data: { user: req.authUser ?? null } });
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  return res.json({ success: true, data: { user: req.authUser } });
});

authRouter.post('/forgot-password', validateBody(forgotPasswordSchema), (req, res) => {
  const { email } = req.body as { email: string };
  const user = db.read().users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  if (user && user.isActive) {
    const resetToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');
    db.mutate((draft) => {
      draft.passwordResets = draft.passwordResets.filter((r) => r.userId !== user.id);
      draft.passwordResets.push({
        id: crypto.randomUUID(),
        userId: user.id,
        email: user.email,
        tokenHash,
        expiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
        createdAt: new Date().toISOString(),
      });
    });
  }
  return res.json({
    success: true,
    data: {
      message:
        'If an active account matches that email, a password reset request has been logged for Super Admin / SMTP dispatch.',
    },
  });
});
