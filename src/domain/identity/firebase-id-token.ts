import { ValidationError } from '../shared-kernel/errors';

/**
 * A Firebase ID token (a JWT) pasted by the user, for accounts that sign in with Apple/Google. It is only ever held
 * in memory to request and exchange a device approval; it is never persisted.
 */
export class FirebaseIdToken {
  private constructor(readonly value: string) {
    Object.freeze(this);
  }

  static of(raw: string): FirebaseIdToken {
    const value = (raw ?? '').trim();
    if (value.length === 0) throw new ValidationError('Firebase ID token must not be empty');
    const parts = value.split('.');
    if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
      throw new ValidationError('Firebase ID token must be a JWT with three dot-separated parts');
    }
    return new FirebaseIdToken(value);
  }

  /**
   * True when the `exp` claim (epoch seconds) is at or before `now`. A token without a readable `exp` is not
   * reported as expired: the server is the judge.
   */
  isExpired(now: Date): boolean {
    const exp = this.expirySeconds();
    return exp !== null && exp * 1000 <= now.getTime();
  }

  private expirySeconds(): number | null {
    try {
      const payload: unknown = JSON.parse(
        Buffer.from(this.value.split('.')[1] ?? '', 'base64url').toString('utf8'),
      );
      const exp = (payload as { exp?: unknown } | null)?.exp;
      return typeof exp === 'number' && Number.isFinite(exp) ? exp : null;
    } catch {
      return null;
    }
  }

  /** Never serialise the secret (defence in depth against accidental logging). */
  toJSON(): string {
    return '[REDACTED FirebaseIdToken]';
  }

  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return '[REDACTED FirebaseIdToken]';
  }
}
