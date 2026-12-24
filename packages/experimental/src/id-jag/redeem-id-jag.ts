import type { webcrypto } from 'node:crypto';
import {
  extractAlgorithmParamsFromJwk,
  isPublicTokenClient,
  type AccessTokenInfo,
  type Jwk,
  type JwkSet,
  type TokenClientInfo,
} from '../internal/index.js';
import {
  ASSERTION_UNTRUSTED_DESCRIPTION,
  IdJagError,
} from './errors.js';
import { ID_JAG_JWT_TYP, type IdJagActor } from './issue-id-jag.js';

export const JWT_BEARER_GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:jwt-bearer';

export const DEFAULT_ASSERTION_CLOCK_SKEW_SEC = 60;

export interface IdJagTrustedIdentityProvider {
  issuer: string;
  jwks: JwkSet;
}

export interface ParsedIdJagRedemptionParams {
  assertion: string;
  scope?: string;
}

export interface IdJagAssertionPayload {
  iss: string;
  sub: string;
  aud: string | string[];
  client_id: string;
  jti: string;
  exp: number;
  iat: number;
  scope?: string;
  resource?: string | string[];
  auth_time?: number;
  acr?: string;
  amr?: string[];
  act?: IdJagActor;
}

export interface IdJagRedemptionGrant {
  subject: string;
  clientId: string;
  scope: string[];
  requestedResources?: string[];
  expiresIn: number;
  idpIssuer: string;
  jti: string;
  authTime?: number;
  acr?: string;
  amr?: string[];
  actor?: IdJagActor;
}

export type IdJagAccessTokenInfo = AccessTokenInfo & {
  act?: IdJagActor;
};

export interface IdJagRedemptionContext {
  params: Record<string, string>;
  client: TokenClientInfo;
  issuer: string;
  identityProviders: IdJagTrustedIdentityProvider[];
  configuredExpiresIn: number;
  now?: Date;
  clockSkewToleranceSec?: number;
}

const FORBIDDEN_KEY_HEADERS = ['jku', 'x5u', 'jwk', 'x5c'] as const;

export function authorizeIdJagRedemptionClient(client: TokenClientInfo): void {
  // [^experimental.id-jag.redeem-id-jag.1]
  const grantTypes = client.grantTypes ?? ['authorization_code'];
  if (!grantTypes.includes(JWT_BEARER_GRANT_TYPE)) {
    throw new IdJagError(
      'unauthorized_client',
      'The client is not authorized to use the jwt-bearer grant type',
    );
  }
  if (isPublicTokenClient(client)) {
    throw new IdJagError(
      'unauthorized_client',
      'Public clients are not allowed to use the jwt-bearer grant type',
    );
  }
}

export function parseIdJagRedemptionParams(
  params: Record<string, string>,
): ParsedIdJagRedemptionParams {
  const assertion = optional(params['assertion']);
  if (assertion === undefined) {
    throw new IdJagError('invalid_request', 'assertion is required');
  }

  // [^experimental.id-jag.redeem-id-jag.2]
  if (optional(params['authorization_details']) !== undefined) {
    throw new IdJagError(
      'invalid_request',
      'authorization_details is not supported for the jwt-bearer grant',
    );
  }

  return {
    assertion,
    scope: optional(params['scope']),
  };
}

export async function verifyIdJagAssertion(options: {
  assertion: string;
  issuer: string;
  clientId: string;
  identityProviders: IdJagTrustedIdentityProvider[];
  now?: Date;
  clockSkewToleranceSec?: number;
}): Promise<IdJagAssertionPayload> {
  const leeway = options.clockSkewToleranceSec ?? DEFAULT_ASSERTION_CLOCK_SKEW_SEC;

  const parts = options.assertion.split('.');
  if (parts.length !== 3) {
    throw invalidAssertion('The provided assertion is not a valid JWS compact serialization');
  }
  const [headerB64, payloadB64, signatureB64] = parts as [string, string, string];

  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = parseBase64UrlJson(headerB64);
    payload = parseBase64UrlJson(payloadB64);
  } catch {
    throw invalidAssertion('The provided assertion is not a valid JWS compact serialization');
  }

  // [^experimental.id-jag.redeem-id-jag.3]
  if (!isIdJagTyp(header['typ'])) {
    throw invalidAssertion(`The assertion typ must be ${ID_JAG_JWT_TYP}`);
  }

  const headerAlg = typeof header['alg'] === 'string' ? header['alg'] : undefined;
  if (!headerAlg || headerAlg === 'none') {
    throw invalidAssertion('The assertion alg is missing or "none"');
  }
  for (const field of FORBIDDEN_KEY_HEADERS) {
    if (field in header) {
      throw invalidAssertion(`The assertion JOSE header contains unsupported field: ${field}`);
    }
  }

  const iss = payload['iss'];
  if (typeof iss !== 'string' || iss.length === 0) {
    throw invalidAssertion(ASSERTION_UNTRUSTED_DESCRIPTION);
  }
  // [^experimental.id-jag.redeem-id-jag.4]
  if (iss === options.issuer) {
    throw invalidAssertion(
      'An assertion issued by this authorization server cannot be redeemed here',
    );
  }
  const identityProvider = options.identityProviders.find((idp) => idp.issuer === iss);
  if (identityProvider === undefined) {
    throw invalidAssertion(ASSERTION_UNTRUSTED_DESCRIPTION);
  }

  // [^experimental.id-jag.redeem-id-jag.5]
  const headerKid = typeof header['kid'] === 'string' ? header['kid'] : undefined;
  const candidates = headerKid
    ? identityProvider.jwks.keys.filter((key) => key.kid === headerKid)
    : identityProvider.jwks.keys.filter((key) => key.alg === headerAlg);

  const signingInput = `${headerB64}.${payloadB64}`;
  let signatureValid = false;
  for (const jwk of candidates) {
    if (jwk.alg !== headerAlg) {
      continue;
    }
    if (await verifySignature(signingInput, signatureB64, jwk)) {
      signatureValid = true;
      break;
    }
  }
  if (!signatureValid) {
    // [^experimental.id-jag.redeem-id-jag.6]
    throw invalidAssertion(ASSERTION_UNTRUSTED_DESCRIPTION);
  }

  // [^experimental.id-jag.redeem-id-jag.7]
  const aud = payload['aud'];
  const audMatches =
    aud === options.issuer ||
    (Array.isArray(aud) && aud.length === 1 && aud[0] === options.issuer);
  if (!audMatches) {
    throw invalidAssertion('The assertion audience does not match this authorization server');
  }

  const nowSeconds = Math.floor((options.now ?? new Date()).getTime() / 1000);
  const exp = payload['exp'];
  if (typeof exp !== 'number') {
    throw invalidAssertion('The assertion is missing an exp claim');
  }
  if (exp + leeway < nowSeconds) {
    throw invalidAssertion('The assertion has expired');
  }
  const iat = payload['iat'];
  if (typeof iat !== 'number') {
    throw invalidAssertion('The assertion is missing an iat claim');
  }
  if (iat > nowSeconds + leeway) {
    throw invalidAssertion('The assertion iat is in the future');
  }
  const nbf = payload['nbf'];
  if (nbf !== undefined) {
    if (typeof nbf !== 'number' || nbf > nowSeconds + leeway) {
      throw invalidAssertion('The assertion is not yet valid');
    }
  }

  const jti = payload['jti'];
  if (typeof jti !== 'string' || jti.length === 0) {
    throw invalidAssertion('The assertion is missing a jti claim');
  }
  const sub = payload['sub'];
  if (typeof sub !== 'string' || sub.length === 0) {
    throw invalidAssertion('The assertion is missing a sub claim');
  }

  // [^experimental.id-jag.redeem-id-jag.8]
  const clientId = payload['client_id'];
  if (typeof clientId !== 'string' || clientId.length === 0) {
    throw invalidAssertion('The assertion is missing a client_id claim');
  }
  if (clientId !== options.clientId) {
    throw invalidAssertion('The assertion client_id does not match the authenticated client');
  }

  const scope = payload['scope'];
  if (scope !== undefined && typeof scope !== 'string') {
    throw invalidAssertion('The assertion scope claim must be a string');
  }

  const resource = payload['resource'];
  if (
    resource !== undefined &&
    typeof resource !== 'string' &&
    !(Array.isArray(resource) && resource.every((value) => typeof value === 'string'))
  ) {
    throw invalidAssertion('The assertion resource claim must be a string or an array of strings');
  }

  const authTime = typeof payload['auth_time'] === 'number' ? payload['auth_time'] : undefined;
  const acr = typeof payload['acr'] === 'string' ? payload['acr'] : undefined;
  const amr =
    Array.isArray(payload['amr']) && payload['amr'].every((value) => typeof value === 'string')
      ? (payload['amr'] as string[])
      : undefined;

  // [^experimental.id-jag.redeem-id-jag.9]
  const act = payload['act'];
  if (act !== undefined && !isValidActorChain(act)) {
    throw invalidAssertion('The assertion act claim is malformed');
  }

  return {
    iss,
    sub,
    aud: aud as string | string[],
    client_id: clientId,
    jti,
    exp,
    iat,
    ...(scope === undefined ? {} : { scope }),
    ...(resource === undefined ? {} : { resource: resource as string | string[] }),
    ...(authTime === undefined ? {} : { auth_time: authTime }),
    ...(acr === undefined ? {} : { acr }),
    ...(amr === undefined ? {} : { amr }),
    ...(act === undefined ? {} : { act: act as IdJagActor }),
  };
}

export function resolveIdJagGrantScope(
  requestedScope: string | undefined,
  assertionScope: string | undefined,
): string[] {
  const granted = splitScope(assertionScope).filter((value) => value !== 'offline_access');
  const requested = splitScope(requestedScope);
  if (requested.length === 0) {
    return granted;
  }
  for (const value of requested) {
    if (!granted.includes(value)) {
      throw new IdJagError(
        'invalid_scope',
        'The requested scope exceeds the scope of the assertion',
      );
    }
  }
  return requested;
}

export async function processIdJagRedemptionRequest(
  context: IdJagRedemptionContext,
): Promise<IdJagRedemptionGrant> {
  if (!Number.isInteger(context.configuredExpiresIn) || context.configuredExpiresIn <= 0) {
    throw new RangeError(
      `configuredExpiresIn must be a positive integer, received ${context.configuredExpiresIn}`,
    );
  }

  // [^experimental.id-jag.redeem-id-jag.10]
  authorizeIdJagRedemptionClient(context.client);

  const parsed = parseIdJagRedemptionParams(context.params);

  const assertion = await verifyIdJagAssertion({
    assertion: parsed.assertion,
    issuer: context.issuer,
    clientId: context.client.clientId,
    identityProviders: context.identityProviders,
    ...(context.now === undefined ? {} : { now: context.now }),
    ...(context.clockSkewToleranceSec === undefined
      ? {}
      : { clockSkewToleranceSec: context.clockSkewToleranceSec }),
  });

  const scope = resolveIdJagGrantScope(parsed.scope, assertion.scope);

  const requestedResources =
    assertion.resource === undefined
      ? undefined
      : typeof assertion.resource === 'string'
        ? [assertion.resource]
        : [...assertion.resource];

  return {
    subject: assertion.sub,
    clientId: context.client.clientId,
    scope,
    ...(requestedResources === undefined ? {} : { requestedResources }),
    expiresIn: context.configuredExpiresIn,
    idpIssuer: assertion.iss,
    jti: assertion.jti,
    ...(assertion.auth_time === undefined ? {} : { authTime: assertion.auth_time }),
    ...(assertion.acr === undefined ? {} : { acr: assertion.acr }),
    ...(assertion.amr === undefined ? {} : { amr: assertion.amr }),
    ...(assertion.act === undefined ? {} : { actor: assertion.act }),
  };
}

function optional(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

function splitScope(scope: string | undefined): string[] {
  if (scope === undefined) return [];
  return [...new Set(scope.split(/\s+/).filter((value) => value.length > 0))];
}

function invalidAssertion(description: string): IdJagError {
  return new IdJagError('invalid_grant', description);
}

function isValidActorChain(value: unknown): value is IdJagActor {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const actor = value as { sub?: unknown; act?: unknown };
  if (typeof actor.sub !== 'string' || actor.sub.length === 0) {
    return false;
  }
  if (actor.act !== undefined && !isValidActorChain(actor.act)) {
    return false;
  }
  return true;
}

function isIdJagTyp(typ: unknown): boolean {
  if (typeof typ !== 'string') return false;
  const normalized = typ.toLowerCase();
  return normalized === ID_JAG_JWT_TYP || normalized === `application/${ID_JAG_JWT_TYP}`;
}

function parseBase64UrlJson(segment: string): Record<string, unknown> {
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) {
    throw new Error('invalid base64url');
  }
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('not a JSON object');
  }
  return parsed as Record<string, unknown>;
}

function base64UrlToArrayBuffer(segment: string): ArrayBuffer {
  if (!/^[A-Za-z0-9_-]*$/.test(segment)) {
    throw new Error('invalid base64url');
  }
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function verifySignature(
  signingInput: string,
  signatureB64: string,
  jwk: Jwk,
): Promise<boolean> {
  let signature: ArrayBuffer;
  try {
    signature = base64UrlToArrayBuffer(signatureB64);
  } catch {
    return false;
  }

  try {
    const algParams = extractAlgorithmParamsFromJwk(jwk as webcrypto.JsonWebKey);
    const publicKey = await crypto.subtle.importKey(
      'jwk',
      jwk as webcrypto.JsonWebKey,
      algParams,
      false,
      ['verify'],
    );

    const algorithm = publicKey.algorithm;
    let verifyParams: webcrypto.AlgorithmIdentifier | webcrypto.EcdsaParams;
    if (algorithm.name === 'RSASSA-PKCS1-v1_5') {
      verifyParams = { name: 'RSASSA-PKCS1-v1_5' };
    } else if (algorithm.name === 'ECDSA' && 'namedCurve' in algorithm) {
      const namedCurve = (algorithm as webcrypto.EcKeyAlgorithm).namedCurve;
      const hash =
        namedCurve === 'P-256' ? 'SHA-256' : namedCurve === 'P-384' ? 'SHA-384' : 'SHA-512';
      verifyParams = { name: 'ECDSA', hash };
    } else {
      return false;
    }

    return await crypto.subtle.verify(
      verifyParams,
      publicKey,
      signature,
      new TextEncoder().encode(signingInput),
    );
  } catch {
    return false;
  }
}
