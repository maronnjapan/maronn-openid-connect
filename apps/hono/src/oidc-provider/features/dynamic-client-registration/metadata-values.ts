import { readJwkCertificateChain, validateClientJwksUri, type Jwk, type JwkSet } from '../../core/index.js';
import { ClientRegistrationError } from './registration-error.js';

// eslint-disable-next-line no-control-regex
const INVISIBLE_CHARACTERS = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/;

export function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function defineOwnProperty(target: Record<string, unknown>, name: string, value: unknown): void {
  Object.defineProperty(target, name, { value, enumerable: true, writable: true, configurable: true });
}

function invalidMetadata(description: string): ClientRegistrationError {
  return new ClientRegistrationError('invalid_client_metadata', description);
}

export function validateDisplayString(value: unknown, name: string, maxLength: number): string {
  if (typeof value !== 'string') {
    throw invalidMetadata(`${name} must be a string`);
  }
  if (value.length > maxLength) {
    throw invalidMetadata(`${name} must be at most ${maxLength} characters`);
  }
  if (INVISIBLE_CHARACTERS.test(value)) {
    throw invalidMetadata(`${name} must not contain control or invisible formatting characters`);
  }
  return value;
}

const URL_MAX_LENGTH = 2048;

export function validateHttpUrl(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > URL_MAX_LENGTH) {
    throw invalidMetadata(`${name} must be an absolute http or https URL`);
  }
  if (INVISIBLE_CHARACTERS.test(value)) {
    throw invalidMetadata(`${name} must be an absolute http or https URL`);
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw invalidMetadata(`${name} must be an absolute http or https URL`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw invalidMetadata(`${name} must be an absolute http or https URL`);
  }
  return value;
}

const REQUEST_URIS_MAX_ENTRIES = 32;
const REQUEST_URIS_DESCRIPTION = 'request_uris must be an array of 1 to 32 absolute https URLs';
const INSECURE_REQUEST_URIS_DESCRIPTION = 'request_uris must be an array of 1 to 32 absolute http or https URLs';

export function validateRequestUris(value: unknown, allowInsecure: boolean): string[] {
  const description = allowInsecure ? INSECURE_REQUEST_URIS_DESCRIPTION : REQUEST_URIS_DESCRIPTION;
  if (!Array.isArray(value) || value.length === 0 || value.length > REQUEST_URIS_MAX_ENTRIES) {
    throw invalidMetadata(description);
  }
  for (const uri of value) {
    if (typeof uri !== 'string' || uri.length === 0 || uri.length > URL_MAX_LENGTH || INVISIBLE_CHARACTERS.test(uri) || /\s/.test(uri)) {
      throw invalidMetadata(description);
    }
    let url: URL;
    try {
      url = new URL(uri);
    } catch {
      throw invalidMetadata(description);
    }
    if (url.protocol !== 'https:' && !(allowInsecure && url.protocol === 'http:')) {
      throw invalidMetadata(description);
    }
  }
  return [...(value as string[])];
}

const CONTACTS_MAX_ENTRIES = 32;
const CONTACT_MAX_LENGTH = 256;

export function validateContacts(value: unknown): string[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > CONTACTS_MAX_ENTRIES) {
    throw invalidMetadata(`contacts must be an array of 1 to ${CONTACTS_MAX_ENTRIES} strings`);
  }
  return value.map((contact) => validateDisplayString(contact, 'each contact', CONTACT_MAX_LENGTH));
}

const SCOPE_SYNTAX = /^[\x21\x23-\x5b\x5d-\x7e]+( [\x21\x23-\x5b\x5d-\x7e]+)*$/;

export function validateScope(value: unknown, supportedScopes: readonly string[] | undefined): string[] {
  if (typeof value !== 'string') {
    throw invalidMetadata('scope must be a space-delimited string of scope values');
  }
  if (!SCOPE_SYNTAX.test(value)) {
    throw invalidMetadata('scope must be a space-delimited string of scope values');
  }
  const scopes = [...new Set(value.split(' '))];
  if (supportedScopes !== undefined && scopes.some((scope) => !supportedScopes.includes(scope))) {
    throw invalidMetadata('scope must contain only scope values this provider supports');
  }
  return scopes;
}

export function validateApplicationType(value: unknown): 'web' | 'native' {
  if (value !== 'web' && value !== 'native') {
    throw invalidMetadata('application_type must be web or native');
  }
  return value;
}

const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

export function validateRedirectUrisForApplicationType(
  redirectUris: readonly string[],
  applicationType: 'web' | 'native',
  grantTypes: readonly string[],
): void {
  if (applicationType === 'native') {
    for (const uri of redirectUris) {
      const url = new URL(uri);
      if (url.protocol === 'https:' || (url.protocol === 'http:' && !LOOPBACK_HOSTS.includes(url.hostname))) {
        throw invalidMetadata(
          'a native client must register custom scheme or loopback http redirect_uris only',
        );
      }
    }
    return;
  }
  if (grantTypes.includes('implicit')) {
    for (const uri of redirectUris) {
      const url = new URL(uri);
      if (url.protocol !== 'https:' || url.hostname === 'localhost') {
        throw invalidMetadata(
          'a web client using the implicit grant must register https redirect_uris that do not use localhost',
        );
      }
    }
  }
}

export function validateDefaultMaxAge(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw invalidMetadata('default_max_age must be a non-negative integer');
  }
  return value;
}

export function validateSigningAlg(value: unknown, name: string, supported: readonly string[]): string {
  if (typeof value !== 'string' || value === 'none' || !supported.includes(value)) {
    throw invalidMetadata(`${name} must be one of ${supported.join(', ')}`);
  }
  return value;
}

const JWKS_URI_DESCRIPTION =
  'jwks_uri must be an absolute https URL without a fragment or userinfo that does not point to a loopback, private or link-local address';

export function validateJwksUri(value: unknown, allowInsecure: boolean): string {
  if (typeof value !== 'string' || INVISIBLE_CHARACTERS.test(value)) {
    throw invalidMetadata(JWKS_URI_DESCRIPTION);
  }
  try {
    return validateClientJwksUri(value, { allowInsecure });
  } catch {
    throw invalidMetadata(JWKS_URI_DESCRIPTION);
  }
}

export function validateRequestObjectSigningAlg(value: unknown, supported: readonly string[]): string {
  if (typeof value !== 'string' || !supported.includes(value)) {
    throw invalidMetadata(`request_object_signing_alg must be one of ${supported.join(', ')}`);
  }
  return value;
}

const JWKS_MAX_KEYS = 16;
const KID_MAX_LENGTH = 128;
const PRIVATE_JWK_MEMBERS = ['d', 'p', 'q', 'dp', 'dq', 'qi', 'oth', 'k'];
const RSA_ALGORITHMS = ['RS256', 'RS384', 'RS512'];
const EC_CURVE_ALGORITHMS: Record<string, string> = { 'P-256': 'ES256', 'P-384': 'ES384', 'P-521': 'ES512' };
const JWKS_DESCRIPTION =
  'jwks must be a JWK Set of 1 to 16 public RSA (RS256, RS384, RS512) or EC (P-256, P-384, P-521) signature keys';

export function validateJwks(value: unknown): JwkSet {
  if (!isJsonObject(value) || !Array.isArray(value['keys'])) {
    throw invalidMetadata(JWKS_DESCRIPTION);
  }
  const keys = value['keys'];
  if (keys.length === 0 || keys.length > JWKS_MAX_KEYS) {
    throw invalidMetadata(JWKS_DESCRIPTION);
  }
  return { keys: keys.map((key) => validateJwk(key)) };
}

function validateJwk(value: unknown): Jwk {
  if (!isJsonObject(value) || (value['kty'] !== 'RSA' && value['kty'] !== 'EC')) {
    throw invalidMetadata(JWKS_DESCRIPTION);
  }
  if (PRIVATE_JWK_MEMBERS.some((member) => member in value)) {
    throw invalidMetadata('jwks must contain public keys only');
  }
  const use = value['use'];
  if (use !== undefined && use !== 'sig') {
    throw invalidMetadata(JWKS_DESCRIPTION);
  }
  const kid = value['kid'];
  if (kid !== undefined) {
    validateDisplayString(kid, 'kid of a jwks key', KID_MAX_LENGTH);
  }
  const alg = value['alg'];
  if (alg !== undefined && typeof alg !== 'string') {
    throw invalidMetadata(JWKS_DESCRIPTION);
  }
  const x5c = readJwkCertificateChain(value['x5c']);
  const common = { ...(kid === undefined ? {} : { kid: kid as string }), use: 'sig' };
  const certificates = x5c === undefined ? {} : { x5c };

  if (value['kty'] === 'RSA') {
    const n = value['n'];
    const e = value['e'];
    if (typeof n !== 'string' || typeof e !== 'string') {
      throw invalidMetadata(JWKS_DESCRIPTION);
    }
    const rsaAlg = alg ?? 'RS256';
    if (!RSA_ALGORITHMS.includes(rsaAlg)) {
      throw invalidMetadata(JWKS_DESCRIPTION);
    }
    return { kty: 'RSA', ...common, alg: rsaAlg, n, e, ...certificates };
  }

  if (value['kty'] === 'EC') {
    const crv = value['crv'];
    const x = value['x'];
    const y = value['y'];
    if (typeof crv !== 'string' || typeof x !== 'string' || typeof y !== 'string') {
      throw invalidMetadata(JWKS_DESCRIPTION);
    }
    const curveAlg = EC_CURVE_ALGORITHMS[crv];
    if (curveAlg === undefined || (alg !== undefined && alg !== curveAlg)) {
      throw invalidMetadata(JWKS_DESCRIPTION);
    }
    return { kty: 'EC', ...common, alg: curveAlg, crv, x, y, ...certificates };
  }

  throw invalidMetadata(JWKS_DESCRIPTION);
}
