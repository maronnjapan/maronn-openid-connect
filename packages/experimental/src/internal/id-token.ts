import {
  verify,
  base64UrlToArrayBufferStrict,
  extractAlgorithmParamsFromJwk,
} from './crypto-utils.js';
import type { Jwk, JwkSet } from './jwks.js';

export const DEFAULT_CLOCK_SKEW_TOLERANCE_SEC = 60;

export class IdTokenHintError extends Error {
  public readonly error: 'login_required';

  constructor(message: string) {
    super(message);
    this.name = 'IdTokenHintError';
    this.error = 'login_required';
  }
}

const FORBIDDEN_KEY_HEADERS = ['jku', 'x5u', 'jwk', 'x5c'] as const;

function assertNoExternalKeyHeaders(header: Record<string, unknown>): void {
  for (const field of FORBIDDEN_KEY_HEADERS) {
    if (field in header) {
      throw new IdTokenHintError(
        `id_token_hint JOSE header contains unsupported field: ${field}`,
      );
    }
  }
}

export async function validateIdTokenHint(
  hint: string,
  options: {
    expectedIss: string;
    expectedAud: string;
    jwks: JwkSet;
  },
  verifyOptions?: { clockSkewToleranceSec?: number },
): Promise<{ sub: string; [key: string]: unknown }> {
  const { expectedIss, expectedAud, jwks } = options;
  const leeway = verifyOptions?.clockSkewToleranceSec ?? DEFAULT_CLOCK_SKEW_TOLERANCE_SEC;

  const { header, payload, signingInput, signature } = decodeIdTokenHint(hint);
  const { algorithm, keyId } = validateIdTokenHintHeader(header);
  const candidates = selectIdTokenHintKeys(jwks.keys, algorithm, keyId);
  await verifyIdTokenHintSignature(signingInput, signature, candidates, algorithm);

  validateIdTokenHintIssuer(payload['iss'], expectedIss);
  validateIdTokenHintAudience(payload['aud'], expectedAud);
  const now = Math.floor(Date.now() / 1000);
  validateIdTokenHintExpiration(payload['exp'], now, leeway);
  validateIdTokenHintIssuedAt(payload['iat'], now, leeway);
  requireIdTokenHintSubject(payload['sub']);

  return payload as { sub: string; [key: string]: unknown };
}

export interface DecodedIdTokenHint {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signingInput: string;
  signature: string;
}

export function decodeIdTokenHint(hint: string): DecodedIdTokenHint {
  if (typeof hint !== 'string' || hint.length === 0) {
    throw new IdTokenHintError('id_token_hint is empty');
  }

  const parts = hint.split('.');
  if (parts.length !== 3) {
    throw new IdTokenHintError('id_token_hint is not a valid JWS compact serialization');
  }
  const [headerB64, payloadB64, signatureB64] = parts as [string, string, string];

  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(new TextDecoder().decode(base64UrlToArrayBufferStrict(headerB64)));
    payload = JSON.parse(new TextDecoder().decode(base64UrlToArrayBufferStrict(payloadB64)));
  } catch {
    throw new IdTokenHintError('id_token_hint header or payload is not valid base64url JSON');
  }

  return { header, payload, signingInput: `${headerB64}.${payloadB64}`, signature: signatureB64 };
}

export function validateIdTokenHintHeader(
  header: Record<string, unknown>,
): { algorithm: string; keyId: string | undefined } {
  const headerAlg = typeof header['alg'] === 'string' ? (header['alg'] as string) : undefined;
  if (!headerAlg || headerAlg === 'none') {
    throw new IdTokenHintError('id_token_hint alg is missing or "none"');
  }
  // [^experimental.internal.id-token.1]
  assertNoExternalKeyHeaders(header);
  const headerKid = typeof header['kid'] === 'string' ? (header['kid'] as string) : undefined;
  return { algorithm: headerAlg, keyId: headerKid };
}

export function selectIdTokenHintKeys<Key extends Pick<Jwk, 'alg' | 'kid'>>(
  keys: readonly Key[],
  algorithm: string,
  keyId?: string,
): Key[] {
  const candidates = keyId
    ? keys.filter((k) => k.kid === keyId)
    : keys.filter((k) => k.alg === algorithm);

  if (candidates.length === 0) {
    throw new IdTokenHintError('No JWK matched the id_token_hint header');
  }
  return candidates;
}

export async function verifyIdTokenHintSignature(
  signingInput: string,
  signature: string,
  candidates: readonly Jwk[],
  algorithm: string,
): Promise<void> {
  for (const jwk of candidates) {
    if (jwk.alg !== algorithm) {
      // [^experimental.internal.id-token.2]
      continue;
    }
    let publicKey: CryptoKey;
    try {
      const algParams = extractAlgorithmParamsFromJwk(jwk);
      publicKey = await crypto.subtle.importKey('jwk', jwk, algParams, false, ['verify']);
    } catch {
      continue;
    }
    try {
      if (await verify(signingInput, signature, publicKey)) {
        return;
      }
    } catch {
    }
  }
  throw new IdTokenHintError('id_token_hint signature verification failed');
}

export function validateIdTokenHintIssuer(issuer: unknown, expectedIssuer: string): void {
  if (issuer !== expectedIssuer) {
    throw new IdTokenHintError('id_token_hint iss does not match expected issuer');
  }
}

export function validateIdTokenHintAudience(audience: unknown, expectedAudience: string): void {
  const matches = audience === expectedAudience ||
    (Array.isArray(audience) && audience.includes(expectedAudience));
  if (!matches) {
    throw new IdTokenHintError('id_token_hint aud does not match expected audience');
  }
}

export function validateIdTokenHintExpiration(expiration: unknown, now: number, leeway: number): void {
  if (typeof expiration !== 'number') {
    throw new IdTokenHintError('id_token_hint is missing exp claim');
  }
  if (expiration + leeway < now) {
    throw new IdTokenHintError('id_token_hint has expired');
  }
}

export function validateIdTokenHintIssuedAt(issuedAt: unknown, now: number, leeway: number): void {
  if (typeof issuedAt !== 'number') {
    throw new IdTokenHintError('id_token_hint is missing iat claim');
  }
  if (issuedAt > now + leeway) {
    throw new IdTokenHintError('id_token_hint iat is in the future');
  }
}

export function requireIdTokenHintSubject(subject: unknown): string {
  if (typeof subject !== 'string' || subject.length === 0) {
    throw new IdTokenHintError('id_token_hint is missing sub claim');
  }
  return subject;
}
