export type ClientRegistrationErrorCode =
  | 'invalid_redirect_uri'
  | 'invalid_client_metadata'
  | 'invalid_software_statement'
  | 'unapproved_software_statement';

export class ClientRegistrationError extends Error {
  readonly error: ClientRegistrationErrorCode;
  readonly errorDescription: string;

  constructor(error: ClientRegistrationErrorCode, errorDescription: string) {
    super(errorDescription);
    this.name = 'ClientRegistrationError';
    this.error = error;
    this.errorDescription = errorDescription;
  }
}

export function isClientRegistrationError(error: unknown): error is ClientRegistrationError {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'ClientRegistrationError' &&
    typeof (error as { error?: unknown }).error === 'string' &&
    typeof (error as { errorDescription?: unknown }).errorDescription === 'string'
  );
}
