import type { IntrospectionResponse } from './core/index.js';

export interface TokenBinding {
  readonly cnf: Readonly<Record<string, string>>;
  readonly tokenType: string;
  readonly refreshTokenCnf?: Readonly<Record<string, string>>;
}

export interface TokenBindingRecord {
  cnf?: Readonly<Record<string, string>>;
  tokenType?: string;
}

export const BEARER_TOKEN_TYPE = 'Bearer';

export const DPOP_TOKEN_TYPE = 'DPoP';

export function tokenTypeOf(binding: TokenBinding | undefined): string {
  return binding?.tokenType ?? BEARER_TOKEN_TYPE;
}

export function accessTokenClaimsOf(binding: TokenBinding | undefined): { cnf?: Readonly<Record<string, string>> } {
  return binding === undefined ? {} : { cnf: binding.cnf };
}

export function accessTokenRecordOf(binding: TokenBinding | undefined): TokenBindingRecord {
  return binding === undefined ? {} : { cnf: binding.cnf, tokenType: binding.tokenType };
}

export function refreshTokenRecordOf(binding: TokenBinding | undefined): TokenBindingRecord {
  return binding?.refreshTokenCnf === undefined ? {} : { cnf: binding.refreshTokenCnf };
}

export function confirmationOf(record: unknown): Readonly<Record<string, string>> | undefined {
  if (typeof record !== 'object' || record === null) return undefined;
  const cnf = (record as { cnf?: unknown }).cnf;
  return typeof cnf === 'object' && cnf !== null && !Array.isArray(cnf) ? (cnf as Record<string, string>) : undefined;
}

export function confirmationRecordOf(record: unknown): { cnf?: Readonly<Record<string, string>> } {
  const cnf = confirmationOf(record);
  return cnf === undefined ? {} : { cnf };
}

export function withTokenBinding(response: IntrospectionResponse, record: unknown): IntrospectionResponse {
  const cnf = confirmationOf(record);
  if (!response.active || cnf === undefined) return response;
  const storedTokenType = (record as TokenBindingRecord).tokenType;
  const otherTokenType = typeof storedTokenType === 'string' ? storedTokenType : response.token_type;
  return { ...response, token_type: typeof cnf.jkt === 'string' ? DPOP_TOKEN_TYPE : otherTokenType, cnf } as IntrospectionResponse;
}
