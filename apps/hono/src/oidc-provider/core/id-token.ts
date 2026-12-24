import { buildJoseHeader, signJwt } from './jwt';
import {
  verify,
  base64UrlToArrayBufferStrict,
  getJwaAlgorithm,
  extractAlgorithmParamsFromJwk,
} from './crypto-utils';
import type { Jwk, JwkSet } from './jwks';
import { isLoopbackHostname } from './loopback';

export interface IdTokenPayload {
  iss: string;
  sub: string;
  aud: string | string[];
  exp: number;
  iat: number;
  auth_time?: number;
  nonce?: string;
  acr?: string;
  amr?: string[];
  azp?: string;
  [key: string]: unknown;
}

export interface GenerateIdTokenOptions {
  payload: IdTokenPayload;
  privateKey: CryptoKey;
  keyId?: string;
}



function validateIssuer(iss: string): void {
  // [^core.id-token.1]
  let url: URL;
  try {
    url = new URL(iss);
  } catch {
    throw new Error('Issuer must be a valid URL');
  }

  // [^core.id-token.2]
  if (url.protocol !== 'https:' && !isLoopbackHostname(url.hostname)) {
    throw new Error('Issuer must use https scheme (except for loopback hosts)');
  }

  // [^core.id-token.3]
  if (url.search) {
    throw new Error('Issuer must not contain query parameters');
  }

  // [^core.id-token.4]
  if (url.hash) {
    throw new Error('Issuer must not contain fragment');
  }
}

export const DEFAULT_CLOCK_SKEW_TOLERANCE_SEC = 60;

export function validatePayload(
  payload: IdTokenPayload,
  options?: { clockSkewToleranceSec?: number },
): void {
  // [^core.id-token.5]
  validateIdTokenIssuer(payload.iss);

  if (!payload.sub) {
    throw new Error('Missing required claim: sub');
  }

  // [^core.id-token.6]
  if (payload.sub.length > 255) {
    throw new Error('Subject identifier must not exceed 255 ASCII characters');
  }

  if (payload.aud === undefined || payload.aud === null) {
    throw new Error('Missing required claim: aud');
  }

  // [^core.id-token.7]
  if (Array.isArray(payload.aud) && payload.aud.length === 0) {
    throw new Error('Audience must not be an empty array');
  }

  // [^core.id-token.8]
  if (Array.isArray(payload.aud)) {
    for (const a of payload.aud) {
      if (typeof a !== 'string' || a.length === 0) {
        throw new Error('Audience array must contain only non-empty strings');
      }
    }
  }

  const leeway = options?.clockSkewToleranceSec ?? DEFAULT_CLOCK_SKEW_TOLERANCE_SEC;
  validateIdTokenExpiration(payload.exp, Math.floor(Date.now() / 1000), leeway);

  if (payload.iat === undefined || payload.iat === null) {
    throw new Error('Missing required claim: iat');
  }

  // [^core.id-token.9]
  if (typeof payload.iat !== 'number') {
    throw new Error('iat must be a number (NumericDate)');
  }

  validateIdTokenAuthorizedParty(payload.aud, payload.azp);
}

export function validateIdTokenIssuer(issuer: string | undefined): void {
  if (!issuer) {
    throw new Error('Missing required claim: iss');
  }
  validateIssuer(issuer);
}

export function validateIdTokenExpiration(expiration: unknown, now: number, leeway: number): void {
  if (expiration === undefined || expiration === null) {
    throw new Error('Missing required claim: exp');
  }

  // [^core.id-token.10]
  if (typeof expiration !== 'number') {
    throw new Error('exp must be a number (NumericDate)');
  }

  if (expiration < now - leeway) {
    throw new Error('Token expiration time is in the past');
  }
}

export function validateIdTokenAuthorizedParty(
  audience: string | readonly string[],
  authorizedParty: string | undefined,
): void {
  // [^core.id-token.11]
  if (Array.isArray(audience) && audience.length > 1) {
    if (!authorizedParty) {
      throw new Error('azp is required when aud contains multiple values');
    }

    // [^core.id-token.12]
    if (!audience.includes(authorizedParty)) {
      throw new Error('azp must be one of the audience values');
    }
  }
}

export async function generateIdToken(options: GenerateIdTokenOptions): Promise<string> {
  const { payload, privateKey, keyId } = options;

  // [^core.id-token.13]
  validatePayload(payload);

  // [^core.id-token.14]
  const header = buildJoseHeader(getJwaAlgorithm(privateKey), 'JWT', keyId);

  return signJwt(header, payload, privateKey);
}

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
  // [^core.id-token.15]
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
      // [^core.id-token.16]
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
