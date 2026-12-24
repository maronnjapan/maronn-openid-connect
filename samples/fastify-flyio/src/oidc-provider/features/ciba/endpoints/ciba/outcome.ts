import { CibaVerificationError } from '../../errors.js';
import { listPendingCibaRequests } from '../../verification.js';
import { resolveGrantableScopes } from '../../../../scopes.js';
import type { ProviderDependencies } from '../../../../dependencies.js';

export interface CibaPendingRequest {
  authReqId: string;
  clientId: string;
  scopes: string[];
  bindingMessage?: string;
  expiresInSeconds: number;
  csrfToken: string;
}

export type CibaOutcome =
  | { kind: 'error'; error: string; statusCode: number }
  | { kind: 'session_required' }
  | { kind: 'invalid_decision' }
  | { kind: 'locked_out' }
  | { kind: 'login'; loginTransactionId: string; csrfToken: string; cookies: string[] }
  | {
      kind: 'invalid_credentials';
      loginTransactionId: string;
      csrfToken: string;
      remainingAttempts: number;
    }
  | { kind: 'pending_requests'; requests: CibaPendingRequest[]; cookies: string[] }
  | { kind: 'completed'; approved: boolean; clientId: string };

export interface CibaDeviceRequestInput {
  cookie: string | null;
}

export interface CibaLoginSubmission extends CibaDeviceRequestInput {
  loginTransactionId: string;
  csrfToken: string;
  username: string;
  password: string;
}

export interface CibaDecisionSubmission extends CibaDeviceRequestInput {
  authReqId: string;
  csrfToken: string;
  decision: string;
}

export function verificationFailure(error: unknown): CibaOutcome {
  if (error instanceof CibaVerificationError) {
    return { kind: 'error', error: error.message, statusCode: error.statusCode };
  }
  throw error;
}

export function remainingSeconds(expiresAt: Date): number {
  return Math.max(0, Math.ceil((expiresAt.getTime() - Date.now()) / 1000));
}

export async function listPendingRequests(
  deps: Pick<ProviderDependencies, 'cibaAuthenticationRequestStore'>,
  subject: string,
): Promise<CibaPendingRequest[]> {
  const cibaStore = deps.cibaAuthenticationRequestStore;
  const pending = await listPendingCibaRequests({ subject, store: cibaStore });
  return Promise.all(
    pending.map(async (record) => ({
      authReqId: record.authReqId,
      clientId: record.clientId,
      scopes: await resolveGrantableScopes(record.scope, subject),
      bindingMessage: record.bindingMessage,
      expiresInSeconds: remainingSeconds(record.expiresAt),
      csrfToken: record.csrfToken ?? '',
    })),
  );
}
