import crypto from 'node:crypto';
import type { PermissionKey, UserRole } from '@orvexa/shared-types';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export interface SessionTokenPayload {
  sub: string;
  role: UserRole;
  iat: number;
  exp: number;
}

export function signSessionToken(
  userId: string,
  role: UserRole,
  secret: string,
  ttlHours: number,
): { token: string; expiresAt: string } {
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = nowSec + ttlHours * 3600;
  const payload: SessionTokenPayload = {
    sub: userId,
    role,
    iat: nowSec,
    exp: expSec,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return {
    token: `${encoded}.${sig}`,
    expiresAt: new Date(expSec * 1000).toISOString(),
  };
}

export function verifySessionToken(
  token: string,
  secret: string,
): SessionTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionTokenPayload;
    if (!parsed.sub || !parsed.exp) return null;
    if (Math.floor(Date.now() / 1000) > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export const ROLE_PERMISSIONS: Record<UserRole, PermissionKey[]> = {
  SUPER_ADMIN: [
    'users:read',
    'users:create',
    'users:update',
    'users:toggle_status',
    'projects:create',
    'projects:read_all',
    'projects:read_assigned',
    'projects:update',
    'projects:delete',
    'projects:assign',
    'regulations:read',
    'regulations:manage',
    'regulations:verify',
    'system:configure',
    'monitoring:read',
    'designs:generate',
    'cad:edit',
    'exports:run',
  ],
  ADMIN: [
    'projects:create',
    'projects:read_assigned',
    'projects:update',
    'regulations:read',
    'designs:generate',
    'cad:edit',
    'exports:run',
  ],
  // Future roles pre-wired cleanly without activating them prematurely
  ARCHITECT: ['projects:create', 'projects:read_assigned', 'projects:update', 'regulations:read', 'designs:generate', 'cad:edit', 'exports:run'],
  CIVIL_ENGINEER: ['projects:read_assigned', 'regulations:read', 'exports:run'],
  CUSTOMER: ['projects:read_assigned'],
  FIRM: ['projects:create', 'projects:read_assigned', 'projects:update', 'regulations:read'],
};

export function getPermissionsForRole(role: UserRole): PermissionKey[] {
  return ROLE_PERMISSIONS[role] ?? [];
}
