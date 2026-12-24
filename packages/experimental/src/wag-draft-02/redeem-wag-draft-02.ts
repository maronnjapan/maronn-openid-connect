import {
  importJwkForJwsVerification,
  type Jwk,
  type JwkSet,
} from '../internal/index.js';
import { WagDraft02Error } from './errors.js';

export const WAG_DRAFT_02_GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:jwt-bearer';

export const WAG_DRAFT_02_JWT_TYP = 'oauth-wag+jwt';

export const WAG_DRAFT_02_GRANT_PROFILE = 'urn:ietf:params:oauth:grant-profile:wag';

export const WAG_DRAFT_02_TOKEN_TYPE = 'urn:ietf:params:oauth:token-type:wag';

export const WAG_DRAFT_02_CLOCK_SKEW_SEC = 60;

export interface WagDraft02Registration {
  id: string;
  issuer: string;
  tenant?: { claim: string; value: string };
}

export interface ParsedWagDraft02Params {
  assertion: string;
  scope?: string;
  resource?: string;
}

export interface DecodedWagDraft02Assertion {
  header: Record<string, unknown>;
  claims: Record<string, unknown>;
  signingInput: string;
  signature: string;
}

export interface WagDraft02Claims {
  iss: string;
  sub: string;
  aud: string | string[];
  exp: number;
  iat: number;
  jti: string;
  scope?: string;
  [claim: string]: unknown;
}

export interface WagDraft02Permissions {
  scopes: readonly string[];
  resources: readonly string[];
}

const FORBIDDEN_KEY_HEADERS = ['jwk', 'jku', 'x5c', 'x5u'] as const;

export function parseWagDraft02Params(params: Record<string, string | undefined>): ParsedWagDraft02Params {
  const assertion = optional(params['assertion']);
  if (assertion === undefined) {
    throw new WagDraft02Error('invalid_request', 'platform', 'assertion is required');
  }
  const scope = optional(params['scope']);
  const resource = optional(params['resource']);
  return {
    assertion,
    ...(scope === undefined ? {} : { scope }),
    ...(resource === undefined ? {} : { resource }),
  };
}

export function decodeWagDraft02Assertion(assertion: string): DecodedWagDraft02Assertion {
  const parts = assertion.split('.');
  if (parts.length !== 3) {
    throw invalidAssertion('the assertion is not a JWS in compact serialization');
  }
  const [headerB64, claimsB64, signature] = parts as [string, string, string];

  let header: Record<string, unknown>;
  let claims: Record<string, unknown>;
  try {
    header = parseBase64UrlJson(headerB64);
    claims = parseBase64UrlJson(claimsB64);
  } catch {
    throw invalidAssertion('the assertion is not a JWS in compact serialization');
  }

  if (!isWagDraft02Typ(header['typ'])) {
    throw invalidAssertion(`the assertion typ must be ${WAG_DRAFT_02_JWT_TYP}`);
  }

  return { header, claims, signingInput: `${headerB64}.${claimsB64}`, signature };
}

export function validateWagDraft02Registrations(
  registrations: readonly WagDraft02Registration[],
  options: { allowInsecureIssuers?: boolean } = {},
): void {
  const ids = new Set<string>();
  const byIssuer = new Map<string, WagDraft02Registration[]>();
  for (const registration of registrations) {
    if (!/^[A-Za-z0-9._-]+$/.test(registration.id)) {
      throw new Error(`WAG registration id "${registration.id}" must consist of letters, digits, ".", "_" and "-"`);
    }
    if (ids.has(registration.id)) {
      throw new Error(`WAG registration id "${registration.id}" is used more than once`);
    }
    ids.add(registration.id);

    if (!isIssuerIdentifier(registration.issuer, options.allowInsecureIssuers === true)) {
      throw new Error(
        `WAG registration "${registration.id}": issuer must be an https URL with no query or fragment component`,
      );
    }
    if (registration.tenant && (registration.tenant.claim === '' || registration.tenant.value === '')) {
      throw new Error(`WAG registration "${registration.id}": tenant needs a claim name and a value`);
    }
    byIssuer.set(registration.issuer, [...(byIssuer.get(registration.issuer) ?? []), registration]);
  }

  for (const [issuer, group] of byIssuer) {
    if (group.length === 1) continue;
    const claim = group[0]?.tenant?.claim;
    const values = new Set(group.map((registration) => registration.tenant?.value));
    const sameClaim = claim !== undefined && group.every((registration) => registration.tenant?.claim === claim);
    if (!sameClaim || values.size !== group.length) {
      throw new Error(
        `WAG registrations that share the issuer ${issuer} must all name the same tenant claim with different values`,
      );
    }
  }
}

export function matchWagDraft02Registration<Registration extends WagDraft02Registration>(
  registrations: readonly Registration[],
  claims: Record<string, unknown>,
): Registration {
  const iss = claims['iss'];
  if (typeof iss !== 'string' || iss === '') {
    throw invalidAssertion('the assertion has no iss claim');
  }
  const matched = registrations.filter(
    (registration) =>
      registration.issuer === iss &&
      (registration.tenant === undefined || claims[registration.tenant.claim] === registration.tenant.value),
  );
  if (matched.length > 1) {
    throw new Error(`The assertion matches more than one WAG registration for the issuer ${iss}`);
  }
  const [registration] = matched;
  if (registration === undefined) {
    throw new WagDraft02Error(
      'invalid_grant',
      'administrator',
      'no Workload Identity Provider registration matches the assertion',
    );
  }
  return registration;
}

export async function verifyWagDraft02Signature(options: {
  assertion: DecodedWagDraft02Assertion;
  jwks: JwkSet;
}): Promise<void> {
  const { header, signingInput, signature } = options.assertion;

  const alg = header['alg'];
  if (typeof alg !== 'string' || alg === '' || alg.toLowerCase() === 'none') {
    throw invalidAssertion('the assertion alg is missing or "none"');
  }
  for (const field of FORBIDDEN_KEY_HEADERS) {
    if (field in header) {
      throw invalidAssertion(`the assertion JOSE header must not carry ${field}`);
    }
  }

  const kid = header['kid'];
  const candidates =
    typeof kid === 'string' ? options.jwks.keys.filter((key) => key.kid === kid) : options.jwks.keys;
  for (const jwk of candidates) {
    if (await verifyWithJwk(signingInput, signature, jwk, alg)) return;
  }
  throw invalidAssertion(
    'the assertion signature cannot be verified with the keys registered for its issuer',
  );
}

export function validateWagDraft02Claims(options: {
  claims: Record<string, unknown>;
  audiences: readonly string[];
  now?: Date;
}): WagDraft02Claims {
  const { claims } = options;
  const leeway = WAG_DRAFT_02_CLOCK_SKEW_SEC;

  const iss = claims['iss'];
  if (typeof iss !== 'string' || iss === '') {
    throw invalidAssertion('the assertion has no iss claim');
  }
  const sub = claims['sub'];
  if (typeof sub !== 'string' || sub === '') {
    throw invalidAssertion('the assertion has no sub claim');
  }

  const aud = claims['aud'];
  const audience = Array.isArray(aud) && aud.length === 1 ? (aud[0] as unknown) : aud;
  if (typeof audience !== 'string' || !options.audiences.includes(audience)) {
    throw invalidAssertion(
      'the assertion aud must be the issuer identifier of this authorization server, as a single value',
    );
  }

  const nowSeconds = Math.floor((options.now ?? new Date()).getTime() / 1000);
  const exp = claims['exp'];
  if (typeof exp !== 'number') {
    throw invalidAssertion('the assertion has no exp claim');
  }
  if (exp + leeway < nowSeconds) {
    throw invalidAssertion('the assertion has expired');
  }
  const iat = claims['iat'];
  if (typeof iat !== 'number') {
    throw invalidAssertion('the assertion has no iat claim');
  }
  if (iat > nowSeconds + leeway) {
    throw invalidAssertion('the assertion iat is in the future');
  }
  const nbf = claims['nbf'];
  if (nbf !== undefined && (typeof nbf !== 'number' || nbf > nowSeconds + leeway)) {
    throw invalidAssertion('the assertion is not yet valid');
  }

  const jti = claims['jti'];
  if (typeof jti !== 'string' || jti === '') {
    throw invalidAssertion('the assertion has no jti claim');
  }
  const scope = claims['scope'];
  if (scope !== undefined && typeof scope !== 'string') {
    throw invalidAssertion('the assertion scope claim must be a string');
  }

  return { ...claims, iss, sub, aud: aud as string | string[], exp, iat, jti, ...(scope === undefined ? {} : { scope }) };
}

export function omitWagDraft02Nickname(claims: WagDraft02Claims): WagDraft02Claims {
  const { nickname: _nickname, ...rest } = claims;
  return rest as WagDraft02Claims;
}

export function resolveWagDraft02Resource(options: {
  requested: string | undefined;
  permitted: readonly string[];
}): string {
  if (options.requested === undefined) {
    throw new WagDraft02Error('invalid_target', 'platform', 'the resource parameter is required');
  }
  if (!options.permitted.includes(options.requested)) {
    throw new WagDraft02Error(
      'invalid_target',
      'administrator',
      'the agent holds no permission for the requested resource',
    );
  }
  return options.requested;
}

export function resolveWagDraft02Scope(options: {
  requested: string | undefined;
  asserted: string | undefined;
  permitted: readonly string[];
}): string[] | undefined {
  const asserted = splitScope(options.asserted);
  const requested = splitScope(options.requested);
  const notAsserted = requested.filter((value) => !asserted.includes(value));
  if (notAsserted.length > 0) {
    throw new WagDraft02Error(
      'invalid_scope',
      'platform',
      `the assertion does not assert the requested scope: ${notAsserted.join(' ')}`,
    );
  }

  const wanted = [...new Set(requested.length > 0 ? requested : asserted)];
  const notPermitted = wanted.filter((value) => !options.permitted.includes(value));
  if (notPermitted.length > 0) {
    throw new WagDraft02Error(
      'invalid_scope',
      'administrator',
      `the agent holds no permission for the requested scope: ${notPermitted.join(' ')}`,
    );
  }
  return wanted.length > 0 ? wanted : undefined;
}

export function resolveWagDraft02ExpiresIn(options: {
  accessTokenExpiresIn: number;
  assertionExpiresAt: number;
  now?: Date;
}): number {
  const nowSeconds = Math.floor((options.now ?? new Date()).getTime() / 1000);
  const remaining = options.assertionExpiresAt + WAG_DRAFT_02_CLOCK_SKEW_SEC - nowSeconds;
  return Math.max(1, Math.min(options.accessTokenExpiresIn, remaining));
}

export function wagDraft02AgentSubject(registration: WagDraft02Registration, sub: string): string {
  return `${registration.id}:${sub}`;
}

function optional(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === '' ? undefined : trimmed;
}

function splitScope(scope: string | undefined): string[] {
  return scope === undefined ? [] : scope.split(' ').filter((value) => value !== '');
}

function invalidAssertion(reason: string): WagDraft02Error {
  return new WagDraft02Error('invalid_grant', 'platform', reason);
}

function isWagDraft02Typ(typ: unknown): boolean {
  if (typeof typ !== 'string') return false;
  const normalized = typ.toLowerCase();
  return normalized === WAG_DRAFT_02_JWT_TYP || normalized === `application/${WAG_DRAFT_02_JWT_TYP}`;
}

function isIssuerIdentifier(value: string, allowInsecure: boolean): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  const schemeAllowed = url.protocol === 'https:' || (allowInsecure && url.protocol === 'http:');
  return schemeAllowed && !value.includes('?') && !value.includes('#');
}

function parseBase64UrlJson(segment: string): Record<string, unknown> {
  const value: unknown = JSON.parse(new TextDecoder().decode(base64UrlToBytes(segment)));
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('not a JSON object');
  }
  return value as Record<string, unknown>;
}

function base64UrlToBytes(segment: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(segment)) {
    throw new Error('invalid base64url');
  }
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function verifyWithJwk(signingInput: string, signature: string, jwk: Jwk, alg: string): Promise<boolean> {
  try {
    const publicKey = await importJwkForJwsVerification(jwk, alg);
    const algorithm = alg.startsWith('ES')
      ? { name: 'ECDSA', hash: `SHA-${alg.slice(2)}` }
      : { name: 'RSASSA-PKCS1-v1_5' };
    return await crypto.subtle.verify(
      algorithm,
      publicKey,
      base64UrlToBytes(signature),
      new TextEncoder().encode(signingInput),
    );
  } catch {
    return false;
  }
}
