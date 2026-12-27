import { CibaVerificationError } from '../../errors.js';
import type { CibaAuthenticationRequestRecord } from '../../request-store.js';
import type { LoginRedirection, ScreenLogin } from '../../../../screen-login.js';
import type { SessionRequestInput } from '../../../../session.js';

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
  | { kind: 'invalid_decision' }
  | LoginRedirection
  | { kind: 'pending_requests'; requests: CibaPendingRequest[] }
  | { kind: 'completed'; approved: boolean; clientId: string };

export interface CibaDeviceRequestInput {
  request: SessionRequestInput;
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

export function cibaScreenLoginOf(issuer: string): ScreenLogin {
  return { clientId: issuer, scope: [], returnTo: '/ciba' };
}

export function cibaApprovalLoginOf(record: CibaAuthenticationRequestRecord): ScreenLogin {
  return { clientId: record.clientId, scope: record.scope, acrValues: record.acrValues, returnTo: '/ciba' };
}
