import type { TokenClientInfo } from '../../core/index.js';
import type { RegisteredClient } from '../../config.js';
import { decodeBase64Url } from './base64url.js';
import { DpopError } from './errors.js';

export type DpopConfirmation = {
  jkt: string;
};

export function buildDpopConfirmation(jkt: string): DpopConfirmation {
  return { jkt };
}

export function readDpopJkt(record: unknown): string | undefined {
  if (typeof record !== 'object' || record === null) return undefined;
  const cnf = (record as { cnf?: unknown }).cnf;
  if (typeof cnf !== 'object' || cnf === null) return undefined;
  const jkt = (cnf as { jkt?: unknown }).jkt;
  return typeof jkt === 'string' ? jkt : undefined;
}

const JWK_THUMBPRINT_BYTES = 32;

export function parseDpopJkt(value: unknown): string | undefined {
  if (value === undefined || value === '') return undefined;
  if (typeof value !== 'string' || decodeBase64Url(value)?.length !== JWK_THUMBPRINT_BYTES) {
    throw new DpopError('invalid_request', 'dpop_jkt must be a base64url SHA-256 JWK Thumbprint');
  }
  return value;
}

export function resolvePushedDpopJkt(dpopJkt: string | undefined, proofJkt: string): string {
  if (dpopJkt !== undefined && dpopJkt !== proofJkt) {
    throw new DpopError('invalid_dpop_proof', 'dpop_jkt does not match the key of the DPoP proof');
  }
  return proofJkt;
}

export function dpopBoundAccessTokensOf(client: TokenClientInfo): boolean {
  const { dpopBoundAccessTokens, registrationMetadata } = client as RegisteredClient & {
    registrationMetadata?: Readonly<Record<string, unknown>>;
  };
  return dpopBoundAccessTokens === true || registrationMetadata?.dpop_bound_access_tokens === true;
}

export function requireDpopProofForClient(dpopBoundAccessTokens: boolean, proof: string | undefined): void {
  if (dpopBoundAccessTokens && proof === undefined) {
    throw new DpopError('invalid_dpop_proof', 'This client must send a DPoP proof with every token request');
  }
}

export function validateDpopBoundGrant(boundJkt: string | undefined, proofJkt: string | undefined): void {
  if (boundJkt === undefined) return;
  if (proofJkt === undefined) {
    throw new DpopError('invalid_grant', 'The grant is bound to a DPoP key, but no DPoP proof was sent');
  }
  if (proofJkt !== boundJkt) {
    throw new DpopError('invalid_grant', 'The DPoP proof key does not match the key the grant is bound to');
  }
}

export function selectDpopRefreshTokenJkt(publicClient: boolean, proofJkt: string | undefined): string | undefined {
  return publicClient ? proofJkt : undefined;
}
