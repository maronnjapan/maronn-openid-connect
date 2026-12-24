import { isClientJwksUriError } from './client-jwks-uri';
import type { ClientKeyResolver } from './client-keys';
import {
  base64UrlToArrayBuffer,
  importJwkForJwsVerification,
  resolveJwkSigningAlg,
  verify,
} from './crypto-utils';
import type { Jwk, JwkSet } from './jwks';
import { TokenError, TokenErrorCode } from './token-error';

export const CLIENT_ASSERTION_TYPE_JWT_BEARER = 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer';

export const SUPPORTED_CLIENT_ASSERTION_SIGNING_ALGS = ['RS256', 'RS384', 'RS512', 'ES256', 'ES384', 'ES512'] as const;

export const DEFAULT_CLIENT_ASSERTION_LEEWAY_SECONDS = 30;

export interface DecodedClientAssertion {
  header: Record<string, unknown>;
  claims: Record<string, unknown>;
  alg: string;
  kid?: string;
  signingInput: string;
  signature: string;
}

export interface ClientAssertionClaimsPolicy {
  clientId: string;
  audiences: readonly string[];
  now: number;
  leewaySeconds?: number;
}

export interface ValidatedClientAssertionClaims {
  jti: string;
  replayWindowEndsAt: number;
}

export interface ClientAssertionJtiStore {
  consume(key: string, expiresAt: number): boolean | Promise<boolean>;
}

function invalidClientAssertion(description: string): TokenError {
  return new TokenError(TokenErrorCode.InvalidClient, description);
}

function decodeJsonObjectSegment(segment: string): Record<string, unknown> | undefined {
  try {
    const decoded: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(base64UrlToArrayBuffer(segment)));
    if (typeof decoded !== 'object' || decoded === null || Array.isArray(decoded)) {
      return undefined;
    }
    return decoded as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

export function decodeClientAssertion(assertion: string): DecodedClientAssertion {
  if (typeof assertion !== 'string' || assertion.length === 0) {
    throw invalidClientAssertion('client_assertion is empty');
  }
  const parts = assertion.split('.');
  if (parts.length !== 3) {
    throw invalidClientAssertion('client_assertion is not a JWS compact serialization');
  }
  const [headerB64, payloadB64, signature] = parts as [string, string, string];
  const header = decodeJsonObjectSegment(headerB64);
  if (header === undefined) {
    throw invalidClientAssertion('client_assertion header is not valid base64url JSON');
  }
  const claims = decodeJsonObjectSegment(payloadB64);
  if (claims === undefined) {
    throw invalidClientAssertion('client_assertion payload is not valid base64url JSON');
  }
  const alg = header['alg'];
  if (typeof alg !== 'string' || alg.length === 0) {
    throw invalidClientAssertion('client_assertion header is missing alg');
  }
  if (header['crit'] !== undefined) {
    throw invalidClientAssertion('client_assertion header carries unsupported crit parameters');
  }
  if (signature === '') {
    throw invalidClientAssertion('client_assertion is not signed');
  }
  const kid = typeof header['kid'] === 'string' ? (header['kid'] as string) : undefined;
  return {
    header,
    claims,
    alg,
    ...(kid === undefined ? {} : { kid }),
    signingInput: `${headerB64}.${payloadB64}`,
    signature,
  };
}

export function validateClientAssertionAlg(
  alg: string,
  options: { supportedAlgs: readonly string[]; registeredAlg?: string },
): void {
  if (alg === 'none' || alg.startsWith('HS')) {
    throw invalidClientAssertion(`client_assertion alg ${alg} is not accepted for private_key_jwt`);
  }
  if (options.registeredAlg !== undefined && alg !== options.registeredAlg) {
    throw invalidClientAssertion('client_assertion alg does not match the registered token_endpoint_auth_signing_alg');
  }
  if (!options.supportedAlgs.includes(alg)) {
    throw invalidClientAssertion(`unsupported client_assertion signing alg: ${alg}`);
  }
}

export function validateClientAssertionSubject(claims: Record<string, unknown>, clientId: string): void {
  if (claims['iss'] !== clientId) {
    throw invalidClientAssertion('client_assertion iss must be the client_id');
  }
  if (claims['sub'] !== clientId) {
    throw invalidClientAssertion('client_assertion sub must be the client_id');
  }
}

export function validateClientAssertionAudience(claims: Record<string, unknown>, audiences: readonly string[]): void {
  const aud = claims['aud'];
  const values = typeof aud === 'string' ? [aud] : Array.isArray(aud) ? aud : undefined;
  if (values === undefined || values.length === 0 || values.some((value) => typeof value !== 'string')) {
    throw invalidClientAssertion('client_assertion aud must be a string or an array of strings');
  }
  if (!values.some((value) => audiences.includes(value as string))) {
    throw invalidClientAssertion('client_assertion aud does not identify this authorization server');
  }
}

export function validateClientAssertionTimes(
  claims: Record<string, unknown>,
  now: number,
  leewaySeconds: number,
): number {
  const exp = claims['exp'];
  if (typeof exp !== 'number' || !Number.isFinite(exp)) {
    throw invalidClientAssertion('client_assertion exp is required');
  }
  if (exp <= now - leewaySeconds) {
    throw invalidClientAssertion('client_assertion has expired');
  }
  for (const name of ['iat', 'nbf'] as const) {
    const value = claims[name];
    if (value === undefined) continue;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw invalidClientAssertion(`client_assertion ${name} must be a number`);
    }
    if (value > now + leewaySeconds) {
      throw invalidClientAssertion(`client_assertion ${name} is in the future`);
    }
  }
  return exp;
}

export function requireClientAssertionJti(claims: Record<string, unknown>): string {
  const jti = claims['jti'];
  if (typeof jti !== 'string' || jti.length === 0) {
    throw invalidClientAssertion('client_assertion jti is required');
  }
  return jti;
}

export function validateClientAssertionClaims(
  claims: Record<string, unknown>,
  policy: ClientAssertionClaimsPolicy,
): ValidatedClientAssertionClaims {
  const leewaySeconds = policy.leewaySeconds ?? DEFAULT_CLIENT_ASSERTION_LEEWAY_SECONDS;
  validateClientAssertionSubject(claims, policy.clientId);
  validateClientAssertionAudience(claims, policy.audiences);
  const exp = validateClientAssertionTimes(claims, policy.now, leewaySeconds);
  const jti = requireClientAssertionJti(claims);
  return { jti, replayWindowEndsAt: Math.ceil(exp + leewaySeconds) };
}

export async function loadClientAssertionKeys(
  resolver: ClientKeyResolver,
  clientId: string,
  kid: string | undefined,
): Promise<JwkSet> {
  try {
    return await resolver.findClientKeys(clientId, 'private_key_jwt', kid === undefined ? {} : { kid });
  } catch (error) {
    // [^core.client-assertion.1]
    if (isClientJwksUriError(error)) {
      throw invalidClientAssertion('the client jwks_uri could not be retrieved');
    }
    throw error;
  }
}

export async function verifyClientAssertionSignature(
  decoded: Pick<DecodedClientAssertion, 'alg' | 'kid' | 'signingInput' | 'signature'>,
  jwks: JwkSet,
): Promise<void> {
  const keys: Jwk[] = jwks.keys;
  if (keys.length === 0) {
    throw invalidClientAssertion('no keys registered to verify the client_assertion');
  }
  const keysOfKid = decoded.kid === undefined ? keys : keys.filter((key) => key.kid === decoded.kid);
  const candidates = keysOfKid.filter(
    (key) => (key.use === undefined || key.use === 'sig') && resolveJwkSigningAlg(key) === decoded.alg,
  );
  if (candidates.length === 0) {
    throw invalidClientAssertion('no registered key matches the client_assertion header');
  }
  for (const jwk of candidates) {
    let publicKey: CryptoKey;
    try {
      publicKey = await importJwkForJwsVerification(jwk, decoded.alg);
    } catch {
      // [^core.client-assertion.2]
      continue;
    }
    try {
      if (await verify(decoded.signingInput, decoded.signature, publicKey)) {
        return;
      }
    } catch {
    }
  }
  throw invalidClientAssertion('client_assertion signature verification failed');
}

export async function consumeClientAssertionJti(
  store: ClientAssertionJtiStore,
  assertion: { clientId: string; jti: string; replayWindowEndsAt: number },
): Promise<void> {
  const first = await store.consume(JSON.stringify([assertion.clientId, assertion.jti]), assertion.replayWindowEndsAt);
  if (!first) {
    throw invalidClientAssertion('client_assertion has already been used');
  }
}
