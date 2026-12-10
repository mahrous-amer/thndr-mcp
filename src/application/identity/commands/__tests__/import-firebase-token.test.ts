import { describe, expect, it, vi } from 'vitest';
import {
  approvalRequest,
  fakeGateway,
  issued,
  loginDeps,
  T0,
} from '../../../../__tests__/support/identity-fakes';
import { DeviceApprovalRequest } from '../../../../domain/identity/device-approval';
import { UpstreamError } from '../../../errors';
import { ImportFirebaseToken } from '../import-firebase-token';

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = (payload: unknown) => `${b64({ alg: 'none' })}.${b64(payload)}.sig`;
const FRESH = jwt({ exp: T0.getTime() / 1000 + 3600, sub: 'user-1' });

const pending = () => fakeGateway({ getApprovalStatus: vi.fn(async () => 'pending' as const) });

describe('ImportFirebaseToken', () => {
  it('declares its contract', () => {
    const uc = new ImportFirebaseToken(loginDeps());
    expect(uc).toMatchObject({
      name: 'login_import_firebase_token',
      kind: 'command',
      context: 'identity',
      destructive: false,
    });
    expect(Object.keys(uc.input)).toEqual(['firebaseToken', 'timeoutSeconds']);
  });

  it('trims the pasted token', async () => {
    const d = loginDeps();
    await new ImportFirebaseToken(d).execute({ firebaseToken: `  ${FRESH}\n`, timeoutSeconds: 5 });
    expect(d.gateway.createApprovalRequest).toHaveBeenCalledWith(FRESH);
  });

  it('rejects expired tokens early', async () => {
    const d = loginDeps();
    const expired = jwt({ exp: T0.getTime() / 1000 - 1 });
    await expect(
      new ImportFirebaseToken(d).execute({ firebaseToken: expired, timeoutSeconds: 5 }),
    ).rejects.toThrow(/expired/);
    expect(d.gateway.createApprovalRequest).not.toHaveBeenCalled();
  });

  it('rejects a non-JWT token', async () => {
    const d = loginDeps();
    await expect(
      new ImportFirebaseToken(d).execute({ firebaseToken: 'x'.repeat(30), timeoutSeconds: 5 }),
    ).rejects.toThrow(/JWT/);
    expect(d.gateway.createApprovalRequest).not.toHaveBeenCalled();
  });

  it('announces the approval code', async () => {
    const onApprovalRequested = vi.fn();
    const gateway = fakeGateway({
      createApprovalRequest: vi.fn(async () =>
        DeviceApprovalRequest.of({ id: 'req-1', secret: 's', humanId: '84', createdAt: T0 }),
      ),
    });
    const d = { ...loginDeps({ gateway }), onApprovalRequested };
    await new ImportFirebaseToken(d).execute({ firebaseToken: FRESH, timeoutSeconds: 5 });
    expect(onApprovalRequested).toHaveBeenCalledTimes(1);
    expect(onApprovalRequested).toHaveBeenCalledWith('84');
  });

  it('works without an onApprovalRequested collaborator', async () => {
    const d = loginDeps();
    await expect(
      new ImportFirebaseToken(d).execute({ firebaseToken: FRESH, timeoutSeconds: 5 }),
    ).resolves.toMatchObject({ authenticated: true });
  });

  it('returns a pending receipt on timeout', async () => {
    const gateway = pending();
    const d = loginDeps({ gateway });
    const result = await new ImportFirebaseToken(d).execute({ firebaseToken: FRESH, timeoutSeconds: 0 });
    expect(result).toEqual({
      status: 'pending',
      authenticated: false,
      message: expect.stringMatching(/approve/i),
      humanId: approvalRequest.humanId,
    });
    expect(gateway.exchangeApproval).not.toHaveBeenCalled();
    expect(d.sessions.saves).toHaveLength(0);
  });

  it('keeps polling at the configured interval until the deadline', async () => {
    const gateway = pending();
    const d = loginDeps({ gateway, pollIntervalMs: 1000 });
    await new ImportFirebaseToken(d).execute({ firebaseToken: FRESH, timeoutSeconds: 3 });
    expect(d.sleep).toHaveBeenCalledTimes(3);
    expect(gateway.getApprovalStatus).toHaveBeenCalledTimes(4);
  });

  it('falls back to a real timer when no sleep is injected', async () => {
    vi.useFakeTimers();
    try {
      let i = 0;
      const gateway = fakeGateway({
        getApprovalStatus: vi.fn(async () => (i++ === 0 ? ('pending' as const) : ('approved' as const))),
      });
      const d = loginDeps({ gateway, pollIntervalMs: 20 });
      const { sleep: _sleep, ...withoutSleep } = d;
      const promise = new ImportFirebaseToken(withoutSleep).execute({
        firebaseToken: FRESH,
        timeoutSeconds: 5,
      });
      await vi.advanceTimersByTimeAsync(20);
      await expect(promise).resolves.toMatchObject({ authenticated: true });
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(['rejected', 'expired'] as const)('reports a %s approval', async (status) => {
    const gateway = fakeGateway({ getApprovalStatus: vi.fn(async () => status) });
    const d = loginDeps({ gateway });
    const result = await new ImportFirebaseToken(d).execute({ firebaseToken: FRESH, timeoutSeconds: 5 });
    expect(result).toEqual({
      status,
      authenticated: false,
      message: `The login request was ${status}. Run the command again to create a new one.`,
      humanId: approvalRequest.humanId,
    });
    expect(gateway.exchangeApproval).not.toHaveBeenCalled();
  });

  it('rejects an already claimed approval', async () => {
    const gateway = fakeGateway({ getApprovalStatus: vi.fn(async () => 'claimed' as const) });
    const d = loginDeps({ gateway });
    await expect(
      new ImportFirebaseToken(d).execute({ firebaseToken: FRESH, timeoutSeconds: 5 }),
    ).rejects.toBeInstanceOf(UpstreamError);
    expect(d.sessions.saves).toHaveLength(0);
  });

  it('polls until approved, exchanges and persists the session', async () => {
    const refreshExpiresAt = new Date(T0.getTime() + 6 * 3_600_000);
    const statuses = ['pending', 'approved'] as const;
    let i = 0;
    const gateway = fakeGateway({
      getApprovalStatus: vi.fn(async () => statuses[i++] ?? 'approved'),
      exchangeApproval: vi.fn(async () => issued({ cookies: { sid: 'r1' }, refreshExpiresAt })),
    });
    const d = loginDeps({ gateway, pollIntervalMs: 500 });
    const result = await new ImportFirebaseToken(d).execute({ firebaseToken: FRESH, timeoutSeconds: 5 });
    expect(gateway.getApprovalStatus).toHaveBeenCalledTimes(2);
    expect(gateway.getApprovalStatus).toHaveBeenCalledWith(approvalRequest, FRESH);
    expect(gateway.exchangeApproval).toHaveBeenCalledWith(approvalRequest, FRESH);
    expect(d.sessions.saves).toHaveLength(1);
    expect(result).toEqual({
      status: 'approved',
      authenticated: true,
      message: 'Logged in to Thndr.',
      humanId: approvalRequest.humanId,
      accessTokenExpiresAt: '2026-01-01T00:15:00.000Z',
      sessionExpiresAt: '2026-01-01T06:00:00.000Z',
    });
  });

  it('reports a null session expiry when unknown', async () => {
    const d = loginDeps();
    const result = await new ImportFirebaseToken(d).execute({ firebaseToken: FRESH, timeoutSeconds: 5 });
    expect(result.sessionExpiresAt).toBeNull();
  });

  it('does not persist the Firebase token', async () => {
    const d = loginDeps();
    await new ImportFirebaseToken(d).execute({ firebaseToken: FRESH, timeoutSeconds: 5 });
    const saved = d.sessions.saves[0]!;
    expect(saved.refresh.cookies).toEqual({ sid: 'r1' });
    expect(saved.accessToken?.value).toBe('new-token');
    expect(Object.values(saved.refresh.cookies)).not.toContain(FRESH);
    expect(saved.accessToken?.value).not.toBe(FRESH);
    expect(JSON.stringify(saved)).not.toContain(FRESH);
  });
});
