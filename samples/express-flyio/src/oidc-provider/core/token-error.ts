import { sanitizeErrorDescription } from './error-utils.js';

export enum TokenErrorCode {
  InvalidRequest = 'invalid_request',
  InvalidClient = 'invalid_client',
  InvalidGrant = 'invalid_grant',
  UnauthorizedClient = 'unauthorized_client',
  UnsupportedGrantType = 'unsupported_grant_type',
  InvalidScope = 'invalid_scope',
  InvalidTarget = 'invalid_target',
}

export class TokenError extends Error {
  public readonly error: TokenErrorCode;
  public readonly errorDescription: string;

  constructor(error: TokenErrorCode, errorDescription: string) {
    const sanitized = sanitizeErrorDescription(errorDescription);
    super(sanitized);
    this.name = 'TokenError';
    this.error = error;
    this.errorDescription = sanitized;
  }

  get statusCode(): number {
    return this.error === TokenErrorCode.InvalidClient ? 401 : 400;
  }

  get wwwAuthenticate(): string | undefined {
    if (this.error === TokenErrorCode.InvalidClient) {
      return 'Basic realm="Client Authentication"';
    }
    return undefined;
  }
}
