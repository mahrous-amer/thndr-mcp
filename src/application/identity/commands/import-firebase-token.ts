import { z } from 'zod';
import { AccessToken } from '../../../domain/identity/access-token';
import type { ApprovalStatus } from '../../../domain/identity/device-approval';
import { FirebaseIdToken } from '../../../domain/identity/firebase-id-token';
import { RefreshCredential } from '../../../domain/identity/refresh-credential';
import { ThndrSession } from '../../../domain/identity/thndr-session';
import { ValidationError } from '../../../domain/shared-kernel/errors';
import { UpstreamError } from '../../errors';
import { Command, type InputOf } from '../../use-case';
import type { LoginDependencies } from '../dependencies';

const input = {
  firebaseToken: z
    .string()
    .min(20)
    .describe('Firebase ID token (a JWT) of the signed-in Thndr user, copied from the browser'),
  timeoutSeconds: z
    .number()
    .int()
    .min(0)
    .max(300)
    .default(60)
    .describe('How long to wait for the approval in the Thndr mobile app'),
};

export type ImportFirebaseTokenResult = {
  status: ApprovalStatus;
  authenticated: boolean;
  message: string;
  humanId: string;
  accessTokenExpiresAt?: string;
  sessionExpiresAt?: string | null;
};

/**
 * Login for accounts that use Apple/Google sign-in: takes a pasted Firebase ID token, requests a device approval,
 * waits for the user to approve it in the Thndr app, then exchanges it for a session and persists it.
 * The Firebase token is never stored.
 */
export class ImportFirebaseToken extends Command<typeof input, ImportFirebaseTokenResult> {
  readonly name = 'login_import_firebase_token';
  readonly title = 'Log in with a Firebase ID token';
  readonly description =
    'Login for accounts that use Apple/Google sign-in. The user signs in at https://x.thndr.app in a browser and ' +
    'pastes their Firebase ID token; the user then approves the login (shown with a short code) in the Thndr mobile ' +
    'app within timeoutSeconds. The token is only sent to Thndr while logging in and is never stored.';
  readonly context = 'identity';
  readonly input = input;

  constructor(
    private readonly deps: Pick<
      LoginDependencies,
      'gateway' | 'sessions' | 'clock' | 'sleep' | 'pollIntervalMs' | 'onApprovalRequested'
    >,
  ) {
    super();
  }

  async execute(params: InputOf<typeof input>): Promise<ImportFirebaseTokenResult> {
    const token = FirebaseIdToken.of(params.firebaseToken);
    if (token.isExpired(this.deps.clock.now())) {
      throw new ValidationError(
        'The Firebase ID token has expired. Copy a fresh one from the browser and try again.',
      );
    }

    const request = await this.deps.gateway.createApprovalRequest(token.value);
    const humanId = request.humanId;
    this.deps.onApprovalRequested?.(humanId);

    const timeoutMs = Math.min(Math.max(params.timeoutSeconds ?? 60, 0), 300) * 1000;
    const interval = Math.max(this.deps.pollIntervalMs ?? 1000, 10);
    const sleep = this.deps.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
    const deadline = this.deps.clock.now().getTime() + timeoutMs;

    let status = await this.deps.gateway.getApprovalStatus(request, token.value);
    while (status === 'pending' || status === 'unknown') {
      if (this.deps.clock.now().getTime() >= deadline) {
        return {
          status,
          authenticated: false,
          message: `Still waiting: approve login code ${humanId} in the Thndr app, then run the command again.`,
          humanId,
        };
      }
      await sleep(interval);
      status = await this.deps.gateway.getApprovalStatus(request, token.value);
    }

    if (status === 'rejected' || status === 'expired') {
      return {
        status,
        authenticated: false,
        message: `The login request was ${status}. Run the command again to create a new one.`,
        humanId,
      };
    }
    if (status === 'claimed') {
      throw new UpstreamError('This approval was already used. Run the command again to create a new one.');
    }

    const issued = await this.deps.gateway.exchangeApproval(request, token.value);
    const session = ThndrSession.establish(
      RefreshCredential.of(issued.cookies, issued.refreshExpiresAt),
      AccessToken.of(issued.accessToken, issued.accessTokenExpiresAt),
      this.deps.clock.now(),
    );
    await this.deps.sessions.save(session);
    return {
      status,
      authenticated: true,
      message: 'Logged in to Thndr.',
      humanId,
      accessTokenExpiresAt: issued.accessTokenExpiresAt.toISOString(),
      sessionExpiresAt: issued.refreshExpiresAt?.toISOString() ?? null,
    };
  }
}
