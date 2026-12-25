import {
  DeviceAuthorizationError,
  DeviceVerificationError,
  type DeviceAuthorizationRecord,
} from '@maronn-openid-connect/experimental/device-authorization-grant';
import type { SessionRequestInput } from '../../../../session.js';

export type DeviceOutcome =
  | { kind: 'code_entry'; userCode: string }
  | { kind: 'invalid_user_code'; userCode: string }
  | { kind: 'error'; error: string; statusCode: number }
  | { kind: 'session_required' }
  | { kind: 'locked_out' }
  | { kind: 'login'; userCode: string; csrfToken: string; cookies: string[] }
  | { kind: 'invalid_credentials'; userCode: string; csrfToken: string; remainingAttempts: number }
  | {
      kind: 'approval';
      userCode: string;
      csrfToken: string;
      clientId: string;
      scopes: string[];
      cookies: string[];
    }
  | { kind: 'completed'; approved: boolean; clientId: string; cookies: string[] };

export interface DeviceUserCodeSubmission {
  cookie: string | null;
  request: SessionRequestInput;
  userCode: string;
}

export interface DeviceLoginSubmission extends DeviceUserCodeSubmission {
  csrfToken: string;
  username: string;
  password: string;
}

export interface DeviceDecisionSubmission extends DeviceUserCodeSubmission {
  csrfToken: string;
  decision: string;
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
