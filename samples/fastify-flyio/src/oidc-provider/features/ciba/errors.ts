import { sanitizeErrorDescription } from '../../core/index.js';

export type BackchannelAuthenticationErrorCode =
  | 'invalid_request'
  | 'invalid_scope'
  | 'unknown_user_id'
  | 'unauthorized_client'
  | 'invalid_binding_message';

export class BackchannelAuthenticationError extends Error {
  readonly code: BackchannelAuthenticationErrorCode;
  readonly errorDescription: string;

  constructor(code: BackchannelAuthenticationErrorCode, errorDescription: string) {
    const sanitized = sanitizeErrorDescription(errorDescription);
    super(sanitized);
    this.name = 'BackchannelAuthenticationError';
    this.code = code;
    this.errorDescription = sanitized;
  }

  get statusCode(): 400 {
    return 400;
  }
}

export class CibaVerificationError extends Error {
  readonly statusCode: 401 | 403;

  constructor(message: string, statusCode: 401 | 403) {
    super(message);
    this.name = 'CibaVerificationError';
    this.statusCode = statusCode;
  }
}

export type CibaGrantErrorCode =
  | 'authorization_pending'
  | 'slow_down'
  | 'expired_token'
  | 'access_denied'
  | 'invalid_grant'
  | 'invalid_request'
  | 'unauthorized_client';

export class CibaGrantError extends Error {
  readonly code: CibaGrantErrorCode;
  readonly errorDescription: string;

  constructor(code: CibaGrantErrorCode, errorDescription: string) {
    const sanitized = sanitizeErrorDescription(errorDescription);
    super(sanitized);
    this.name = 'CibaGrantError';
    this.code = code;
    this.errorDescription = sanitized;
  }

  get statusCode(): 400 {
    return 400;
  }
}
