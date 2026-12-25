import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSessionToken,
  hashPassword,
  isAllowedOrigin,
  safeSqlNumber,
  sanitizeId,
  timingSafeStringEqual,
  verifyPasswordHash,
  verifySessionToken,
} from './security';

test('hashPassword and verifyPasswordHash validate matching passcodes and reject wrong ones', () => {
  const hash = hashPassword('Razi-Strong-Pass-99!');
  assert.equal(hash.startsWith('scrypt:'), true);
  assert.equal(verifyPasswordHash('Razi-Strong-Pass-99!', hash), true);
  assert.equal(verifyPasswordHash('wrong-password', hash), false);
  assert.equal(verifyPasswordHash('Razi-Strong-Pass-99!', 'invalid-format'), false);
});

test('timingSafeStringEqual compares equal and unequal strings accurately', () => {
  assert.equal(timingSafeStringEqual('abc-123', 'abc-123'), true);
  assert.equal(timingSafeStringEqual('abc-123', 'abc-124'), false);
  assert.equal(timingSafeStringEqual('short', 'much-longer-value'), false);
});

test('createSessionToken and verifySessionToken reject tampered and expired tokens', () => {
  const now = 1_700_000_000_000;
  const token = createSessionToken('admin', now);
  const valid = verifySessionToken(token, now + 1000);
  assert.equal(valid.valid, true);
  assert.equal(valid.role, 'admin');

  const tampered = token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A');
  assert.equal(verifySessionToken(tampered, now + 1000).valid, false);
  assert.equal(verifySessionToken(token, now + 13 * 60 * 60 * 1000).valid, false);
  assert.equal(verifySessionToken('not-a-token', now).valid, false);
});

test('isAllowedOrigin blocks cross-origin and null origins while permitting host and APP_URL', () => {
  assert.equal(isAllowedOrigin(undefined, 'localhost:3000', undefined), true);
  assert.equal(isAllowedOrigin('null', 'localhost:3000', undefined), false);
  assert.equal(isAllowedOrigin('http://localhost:3000', 'localhost:3000', undefined), true);
  assert.equal(
    isAllowedOrigin('https://razirobotic.ir', 'internal:3000', 'https://razirobotic.ir/ert'),
    true,
  );
  assert.equal(
    isAllowedOrigin('https://attacker.example', 'localhost:3000', 'https://razirobotic.ir/ert'),
    false,
  );
  assert.equal(isAllowedOrigin('javascript:alert(1)', 'localhost:3000', undefined), false);
});

test('safeSqlNumber sanitizes non-finite, negative, and injection-like values', () => {
  assert.equal(safeSqlNumber(42.56789), '42.5679');
  assert.equal(safeSqlNumber(42.6, true), '43');
  assert.equal(safeSqlNumber(-10), '0');
  assert.equal(safeSqlNumber(Number.NaN), '0');
  assert.equal(safeSqlNumber(Number.POSITIVE_INFINITY), '0');
  assert.equal(safeSqlNumber('1; DROP TABLE robot_projects; --'), '0');
});

test('sanitizeId permits safe identifiers and rejects traversal or SQL chars', () => {
  assert.equal(sanitizeId('proj_rover-4wd'), 'proj_rover-4wd');
  assert.equal(sanitizeId('../../etc/passwd'), null);
  assert.equal(sanitizeId("id' OR 1=1--"), null);
  assert.equal(sanitizeId('a'.repeat(65)), null);
});
