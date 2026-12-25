import { CibaVerificationError } from '../../errors.js';
import { listPendingCibaRequests } from '../../verification.js';
import { missingLoginMethodsError, sessionMeetsLoginPolicy } from '../../../../login-policy.js';
import { resolveGrantableScopes } from '../../../../scopes.js';
import type { ProviderSession, SessionRequestInput } from '../../../../session.js';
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
  request: SessionRequestInput;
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
  deps: Pick<ProviderDependencies, 'cibaAuthenticationRequestStore' | 'loginMethods' | 'loginPolicy'>,
  session: Pick<ProviderSession, 'subject' | 'loginMethods'>,
  request: SessionRequestInput,
): Promise<{ requests: CibaPendingRequest[] } | ReturnType<typeof missingLoginMethodsError>> {
  const cibaStore = deps.cibaAuthenticationRequestStore;
  const pending = await listPendingCibaRequests({ subject: session.subject, store: cibaStore });
  const canApprove = await Promise.all(
    pending.map((record) => sessionMeetsLoginPolicy(deps, session, record, request)),
  );
  // [^ciba.ciba.outcome.1]
  if (pending.length > 0 && !canApprove.includes(true)) return missingLoginMethodsError();
  const requests = await Promise.all(
    pending.map(async (record) => ({
      authReqId: record.authReqId,
      clientId: record.clientId,
      scopes: await resolveGrantableScopes(record.scope, session.subject),
      bindingMessage: record.bindingMessage,
      expiresInSeconds: remainingSeconds(record.expiresAt),
      csrfToken: record.csrfToken ?? '',
    })),
  );
  return { requests };
}
