import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getPermissionsForRole,
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './auth.crypto.ts';

test('scrypt password hashing verifies matching password and rejects wrong password', () => {
  const hash = hashPassword('OrvexaAdmin!2026');
  assert.ok(hash.startsWith('scrypt$'));
  assert.equal(verifyPassword('OrvexaAdmin!2026', hash), true);
  assert.equal(verifyPassword('WrongPassword', hash), false);
});

test('HMAC session token signs and verifies payload and rejects tampering', () => {
  const secret = 'test-session-secret-key-at-least-32-chars';
  const signed = signSessionToken('user-1', 'SUPER_ADMIN', secret, 24);
  const verified = verifySessionToken(signed.token, secret);
  assert.ok(verified);
  assert.equal(verified?.sub, 'user-1');
  assert.equal(verified?.role, 'SUPER_ADMIN');
  assert.equal(verifySessionToken(`${signed.token}tamper`, secret), null);
});

test('RBAC prevents Admin from user management and regulation verification', () => {
  const adminPerms = getPermissionsForRole('ADMIN');
  const superPerms = getPermissionsForRole('SUPER_ADMIN');
  assert.equal(adminPerms.includes('users:create'), false);
  assert.equal(adminPerms.includes('regulations:verify'), false);
  assert.equal(adminPerms.includes('cad:edit'), true);
  assert.equal(superPerms.includes('users:create'), true);
  assert.equal(superPerms.includes('regulations:verify'), true);
});
