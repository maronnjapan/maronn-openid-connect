import {
  DeviceAuthorizationError,
  DeviceVerificationError,
  type DeviceAuthorizationRecord,
} from '@maronn-openid-connect/experimental/device-authorization-grant';
import type { FormPostOrigin } from '../../../../cookies.js';
import type { LoginRedirection, ScreenLogin } from '../../../../screen-login.js';
import type { SessionRequestInput } from '../../../../session.js';

export type DeviceOutcome =
  | { kind: 'code_entry'; userCode: string }
  | { kind: 'invalid_user_code'; userCode: string }
  | { kind: 'code_accepted'; userCode: string; cookies: string[] }
  | { kind: 'error'; error: string; statusCode: number }
  | LoginRedirection
  | { kind: 'approval'; userCode: string; csrfToken: string; clientId: string; scopes: string[] }
  | { kind: 'completed'; approved: boolean; clientId: string; cookies: string[] };

export interface DeviceUserCodeSubmission extends FormPostOrigin {
  userCode: string;
}

export interface DeviceApprovalRequest {
  cookie: string | null;
  request: SessionRequestInput;
  userCode: string;
}

export interface DeviceDecisionSubmission extends DeviceApprovalRequest {
  csrfToken: string;
  decision: string;
}

export function deviceApprovalPathOf(userCode: string): string {
  return '/device/approve?' + new URLSearchParams({ user_code: userCode }).toString();
}

export function deviceApprovalLoginOf(record: DeviceAuthorizationRecord): ScreenLogin {
  return { clientId: record.clientId, scope: record.scope, returnTo: deviceApprovalPathOf(record.userCodeDisplay) };
}

export function remainingTtlSeconds(record: DeviceAuthorizationRecord): number {
  return Math.max(0, Math.ceil((record.expiresAt.getTime() - Date.now()) / 1000));
}

export function verificationFailure(error: unknown): DeviceOutcome {
  if (error instanceof DeviceVerificationError) {
    return { kind: 'error', error: error.message, statusCode: error.statusCode };
  }
  if (error instanceof DeviceAuthorizationError) {
    return { kind: 'error', error: error.errorDescription, statusCode: 400 };
  }
  throw error;
}
