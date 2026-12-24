const DPOP_ERROR_CODES = [
  'invalid_dpop_proof',
  'invalid_grant',
  'invalid_token',
  'invalid_request',
  'use_dpop_nonce',
] as const;

export type DpopErrorCode = (typeof DPOP_ERROR_CODES)[number];

export class DpopError extends Error {
  public readonly error: DpopErrorCode;
  public readonly errorDescription: string;

  constructor(error: DpopErrorCode, errorDescription: string) {
    super(errorDescription);
    this.name = 'DpopError';
    this.error = error;
    this.errorDescription = errorDescription;
  }
}

export function isDpopError(value: unknown): value is DpopError {
  if (value instanceof DpopError) return true;
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as { name?: unknown; error?: unknown; errorDescription?: unknown };
  return (
    candidate.name === 'DpopError' &&
    (DPOP_ERROR_CODES as readonly unknown[]).includes(candidate.error) &&
    typeof candidate.errorDescription === 'string'
  );
}
