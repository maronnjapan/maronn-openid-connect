import type { ProviderConfig } from '../../config.js';
import { mtlsEndpointAliasOf } from '../../mtls-endpoint-aliases.js';
import { decodeBase64Url, encodeBase64Url } from './base64url.js';
import { dpopSigningAlgsOf } from './config.js';
import { DpopError } from './errors.js';
import { normalizeDpopHtu } from './htu.js';
import { computeJwkThumbprint, isSupportedDpopSigningAlg, validateDpopProofJwk, verifyJwsSignature, type DpopPublicJwk } from './jwk.js';
import { dpopNonceKeyOf, verifyDpopNonce, type DpopNonceScope, type DpopNonceServer, type DpopNoncePolicy } from './nonce.js';
import type { ProviderDependencies } from '../../dependencies.js';

export interface DpopProofInput {
  dpop: string | null;
  method: string;
}

export interface DpopProofTarget {
  method: string;
  path: string;
  accessToken?: string;
  nonceServer?: DpopNonceServer;
  nonceCheckedAt?: number;
}

export async function verifyDpopRequestProof(deps: Pick<ProviderDependencies, 'config' | 'dpopNonceSecret' | 'clientAssertionJtiStore'>, proof: string, target: DpopProofTarget): Promise<string> {
  const config: ProviderConfig = deps.config;
  const decoded = decodeDpopProof(proof);
  validateDpopProofAlg(decoded.alg, dpopSigningAlgsOf(config));
  const jwk = validateDpopProofJwk(decoded.jwk, decoded.alg);
  await verifyDpopProofSignature(decoded, jwk);
  const now = Math.floor(Date.now() / 1000);
  const claims = validateDpopProofClaims(decoded.claims, {
    method: target.method,
    uris: endpointUrisOf(config, target.path),
    now,
    maxAgeSeconds: config.dpopProofMaxAgeSeconds,
    leewaySeconds: config.dpopProofLeewaySeconds,
  });
  if (target.nonceServer !== undefined) {
    await validateDpopProofNonce(
      decoded.claims,
      await dpopNonceKeyOf(deps.dpopNonceSecret),
      { server: target.nonceServer, issuer: config.issuer },
      { now: target.nonceCheckedAt ?? now, lifetimeSeconds: config.dpopNonceLifetimeSeconds },
    );
  }
  if (target.accessToken !== undefined) {
    await validateDpopProofAccessTokenHash(decoded.claims, target.accessToken);
  }
  const jkt = await computeJwkThumbprint(jwk);
  // [^dpop.proof.1]
  await consumeDpopProofJti(deps.clientAssertionJtiStore, { jkt, jti: claims.jti, replayWindowEndsAt: claims.replayWindowEndsAt });
  return jkt;
}

const DPOP_PROOF_TYPES: readonly string[] = ['dpop+jwt', 'application/dpop+jwt'];

const MAX_DPOP_PROOF_JTI_LENGTH = 256;

export interface DecodedDpopProof {
  header: Record<string, unknown>;
  claims: Record<string, unknown>;
  alg: string;
  jwk: unknown;
  signingInput: string;
  signature: string;
}

export interface DpopProofClaimsPolicy {
  method: string;
  uris: readonly string[];
  now: number;
  maxAgeSeconds: number;
  leewaySeconds: number;
}

export interface ValidatedDpopProofClaims {
  jti: string;
  iat: number;
  replayWindowEndsAt: number;
}

export interface DpopProofJtiStore {
  consume(key: string, expiresAt: number): boolean | Promise<boolean>;
}

export function readDpopProofHeader(value: string | null | undefined): string | undefined {
  if (value === null || value === undefined) return undefined;
  if (value.includes(',')) {
    throw invalidProof('More than one DPoP header is not allowed');
  }
  if (value === '' || /\s/.test(value)) {
    throw invalidProof('The DPoP header is not a single JWT');
  }
  return value;
}

export function decodeDpopProof(proof: string): DecodedDpopProof {
  const segments = proof.split('.');
  if (segments.length !== 3) {
    throw invalidProof('The DPoP proof is not a JWS in the compact serialization');
  }
  const [headerSegment = '', payloadSegment = '', signature = ''] = segments;
  const header = decodeJsonObject(headerSegment);
  const claims = decodeJsonObject(payloadSegment);
  if (header === undefined || claims === undefined || signature === '' || decodeBase64Url(signature) === undefined) {
    throw invalidProof('The DPoP proof is not a JWS in the compact serialization');
  }
  if (typeof header.typ !== 'string' || !DPOP_PROOF_TYPES.includes(header.typ.toLowerCase())) {
    throw invalidProof('The DPoP proof typ header must be dpop+jwt');
  }
  if (typeof header.alg !== 'string') {
    throw invalidProof('The DPoP proof has no alg header');
  }
  if (!('jwk' in header)) {
    throw invalidProof('The DPoP proof has no jwk header');
  }
  if ('crit' in header) {
    throw invalidProof('The DPoP proof has a crit header this server does not understand');
  }
  return {
    header,
    claims,
    alg: header.alg,
    jwk: header.jwk,
    signingInput: `${headerSegment}.${payloadSegment}`,
    signature,
  };
}

export function validateDpopProofAlg(alg: string, acceptedAlgs: readonly string[]): void {
  if (!isSupportedDpopSigningAlg(alg) || !acceptedAlgs.includes(alg)) {
    throw invalidProof('The DPoP proof alg is not supported');
  }
}

export async function verifyDpopProofSignature(
  decoded: Pick<DecodedDpopProof, 'alg' | 'signingInput' | 'signature'>,
  jwk: DpopPublicJwk,
): Promise<void> {
  const signature = decodeBase64Url(decoded.signature);
  if (signature === undefined || !(await verifyJwsSignature(jwk, decoded.alg, decoded.signingInput, signature))) {
    throw invalidProof('The DPoP proof signature is invalid');
  }
}

export function validateDpopProofClaims(
  claims: Record<string, unknown>,
  policy: DpopProofClaimsPolicy,
): ValidatedDpopProofClaims {
  const { maxAgeSeconds: maxAge, leewaySeconds: leeway } = policy;
  if (![maxAge, leeway].every((seconds) => Number.isFinite(seconds) && seconds >= 0)) {
    throw new Error('The iat window of the DPoP proof checks (dpopProofMaxAgeSeconds, dpopProofLeewaySeconds) must be non-negative finite numbers');
  }
  const { jti, htm, htu, iat } = claims;
  if (typeof jti !== 'string' || jti === '') {
    throw invalidProof('The DPoP proof has no jti claim');
  }
  // [^dpop.proof.2]
  if (jti.length > MAX_DPOP_PROOF_JTI_LENGTH) {
    throw invalidProof('The DPoP proof jti claim is too long');
  }
  if (htm !== policy.method) {
    throw invalidProof('The DPoP proof htm claim does not match the request method');
  }
  const presented = typeof htu === 'string' ? normalizeDpopHtu(htu) : undefined;
  if (presented === undefined || !policy.uris.some((uri) => normalizeDpopHtu(uri) === presented)) {
    throw invalidProof('The DPoP proof htu claim does not match the request URI');
  }
  if (typeof iat !== 'number' || !Number.isFinite(iat)) {
    throw invalidProof('The DPoP proof has no iat claim');
  }
  const { nbf, exp } = claims;
  if (nbf !== undefined && (typeof nbf !== 'number' || !Number.isFinite(nbf) || nbf > policy.now + leeway)) {
    throw invalidProof('The DPoP proof is not yet valid');
  }
  if (exp !== undefined && (typeof exp !== 'number' || !Number.isFinite(exp) || exp <= policy.now)) {
    throw invalidProof('The DPoP proof has expired');
  }
  if (iat > policy.now + leeway || iat < policy.now - maxAge - leeway) {
    throw invalidProof('The DPoP proof iat claim is not within the acceptable window');
  }
  // [^dpop.proof.3]
  return { jti, iat, replayWindowEndsAt: Math.floor(iat + maxAge + leeway) + 1 };
}

const DPOP_NONCE_DESCRIPTIONS: Readonly<Record<DpopNonceServer, { missing: string; stale: string }>> = {
  'authorization-server': {
    missing: 'Authorization server requires nonce in DPoP proof',
    stale: 'The DPoP proof nonce is not a nonce the authorization server recently provided',
  },
  'resource-server': {
    missing: 'Resource server requires nonce in DPoP proof',
    stale: 'The DPoP proof nonce is not a nonce the resource server recently provided',
  },
};

export async function validateDpopProofNonce(
  claims: Record<string, unknown>,
  key: CryptoKey,
  scope: DpopNonceScope,
  policy: DpopNoncePolicy,
): Promise<void> {
  const descriptions = DPOP_NONCE_DESCRIPTIONS[scope.server];
  if (!('nonce' in claims)) {
    throw new DpopError('use_dpop_nonce', descriptions.missing);
  }
  if (typeof claims.nonce !== 'string' || !(await verifyDpopNonce(key, claims.nonce, scope, policy))) {
    throw new DpopError('use_dpop_nonce', descriptions.stale);
  }
}

export async function computeDpopAccessTokenHash(accessToken: string): Promise<string> {
  return sha256Base64Url(accessToken);
}

export async function validateDpopProofAccessTokenHash(
  claims: Record<string, unknown>,
  accessToken: string,
): Promise<void> {
  if (typeof claims.ath !== 'string' || claims.ath !== (await computeDpopAccessTokenHash(accessToken))) {
    throw invalidProof('The DPoP proof ath claim does not match the access token');
  }
}

export async function consumeDpopProofJti(
  store: DpopProofJtiStore,
  proof: { jkt: string; jti: string; replayWindowEndsAt: number },
): Promise<void> {
  const key = JSON.stringify(['dpop', proof.jkt, await sha256Base64Url(proof.jti)]);
  const first = await store.consume(key, proof.replayWindowEndsAt);
  if (!first) {
    throw invalidProof('The DPoP proof has already been used');
  }
}

function endpointUrisOf(config: Pick<ProviderConfig, 'issuer' | 'mtlsEndpointAliases'>, path: string): string[] {
  const issuer = config.issuer;
  const alias = mtlsEndpointAliasOf(config, path);
  const aliases = alias === undefined ? [] : [alias];
  const advertised = `${issuer}${path}`;
  if (!issuer.endsWith('/') || !path.startsWith('/')) return [advertised, ...aliases];
  return [advertised, `${issuer.slice(0, -1)}${path}`, ...aliases];
}

async function sha256Base64Url(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return encodeBase64Url(digest);
}

function decodeJsonObject(segment: string): Record<string, unknown> | undefined {
  const bytes = decodeBase64Url(segment);
  if (bytes === undefined || bytes.length === 0) return undefined;
  try {
    const decoded: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (typeof decoded !== 'object' || decoded === null || Array.isArray(decoded)) return undefined;
    return decoded as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

function invalidProof(description: string): DpopError {
  return new DpopError('invalid_dpop_proof', description);
}
