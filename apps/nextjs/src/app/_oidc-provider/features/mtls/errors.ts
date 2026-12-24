const MTLS_ERROR_CODES = [
  'invalid_request',
  'invalid_grant',
  'invalid_token',
] as const;

export type MtlsErrorCode = (typeof MTLS_ERROR_CODES)[number];

export class MtlsError extends Error {
  public readonly error: MtlsErrorCode;
  public readonly errorDescription: string;

  constructor(error: MtlsErrorCode, errorDescription: string) {
    super(errorDescription);
    this.name = 'MtlsError';
    this.error = error;
    this.errorDescription = errorDescription;
  }
}

export function isMtlsError(value: unknown): value is MtlsError {
  if (value instanceof MtlsError) return true;
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as { name?: unknown; error?: unknown; errorDescription?: unknown };
  return (
    candidate.name === 'MtlsError' &&
    (MTLS_ERROR_CODES as readonly unknown[]).includes(candidate.error) &&
    typeof candidate.errorDescription === 'string'
  );
}
