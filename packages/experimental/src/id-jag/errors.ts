import { sanitizeErrorDescription } from '../internal/index.js';

export type IdJagErrorCode =
  | 'invalid_request'
  | 'invalid_grant'
  | 'unauthorized_client'
  | 'invalid_scope'
  | 'invalid_target';

export class IdJagError extends Error {
  readonly code: IdJagErrorCode;
  readonly errorDescription: string;

  constructor(code: IdJagErrorCode, errorDescription: string) {
    const sanitized = sanitizeErrorDescription(errorDescription);
    super(sanitized);
    this.name = 'IdJagError';
    this.code = code;
    this.errorDescription = sanitized;
  }

  get statusCode(): 400 {
    return 400;
  }
}

export const SUBJECT_TOKEN_INVALID_DESCRIPTION =
  'The provided subject_token is not valid';

export const ACTOR_TOKEN_INVALID_DESCRIPTION =
  'The provided actor_token is not valid';

export const ASSERTION_UNTRUSTED_DESCRIPTION =
  'The assertion issuer is not trusted or the assertion signature is invalid';
