import { describe, expect, it } from 'vitest';
import { ValidationError } from '../../shared-kernel/errors';
import { FirebaseIdToken } from '../firebase-id-token';

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = (payload: unknown) => `${b64({ alg: 'none' })}.${b64(payload)}.sig`;
const NOW = new Date('2026-01-01T00:00:00Z');
const nowSeconds = NOW.getTime() / 1000;

describe('FirebaseIdToken', () => {
  it('trims and keeps the token', () => {
    expect(FirebaseIdToken.of('  a.b.c\n').value).toBe('a.b.c');
  });

  it('is immutable', () => {
    expect(Object.isFrozen(FirebaseIdToken.of('a.b.c'))).toBe(true);
  });

  it.each(['nope', 'a.b', 'a.b.c.d', '   ', '', 'a..c'])('rejects a non-JWT: %j', (raw) => {
    expect(() => FirebaseIdToken.of(raw)).toThrow(ValidationError);
  });

  it('reads expiry from the payload', () => {
    expect(FirebaseIdToken.of(jwt({ exp: nowSeconds - 60 })).isExpired(NOW)).toBe(true);
    expect(FirebaseIdToken.of(jwt({ exp: nowSeconds })).isExpired(NOW)).toBe(true);
    expect(FirebaseIdToken.of(jwt({ exp: nowSeconds + 60 })).isExpired(NOW)).toBe(false);
  });

  it('does not treat a missing or garbled exp as expired', () => {
    expect(FirebaseIdToken.of(jwt({})).isExpired(NOW)).toBe(false);
    expect(FirebaseIdToken.of(jwt({ exp: 'soon' })).isExpired(NOW)).toBe(false);
    expect(FirebaseIdToken.of(jwt(null)).isExpired(NOW)).toBe(false);
    expect(FirebaseIdToken.of('a.@@@.c').isExpired(NOW)).toBe(false);
  });

  it('never serialises the secret', () => {
    const token = FirebaseIdToken.of('a.b.c');
    expect(JSON.stringify(token)).not.toContain('a.b.c');
  });
});
