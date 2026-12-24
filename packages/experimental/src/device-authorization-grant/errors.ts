import { sanitizeErrorDescription } from '../internal/index.js';

export type DeviceAuthorizationErrorCode =
  | 'authorization_pending'
  | 'slow_down'
  | 'access_denied'
  | 'expired_token'
  | 'invalid_request'
  | 'invalid_grant'
  | 'invalid_scope'
  | 'unauthorized_client';

export class DeviceAuthorizationError extends Error {
  readonly code: DeviceAuthorizationErrorCode;
  readonly errorDescription: string;

  constructor(code: DeviceAuthorizationErrorCode, errorDescription: string) {
    const sanitized = sanitizeErrorDescription(errorDescription);
    super(sanitized);
    this.name = 'DeviceAuthorizationError';
    this.code = code;
    this.errorDescription = sanitized;
  }

  get statusCode(): 400 {
    return 400;
  }
}

export class DeviceVerificationError extends Error {
  readonly statusCode: 401 | 403;

  constructor(message: string, statusCode: 401 | 403) {
    super(message);
    this.name = 'DeviceVerificationError';
    this.statusCode = statusCode;
  }
}
