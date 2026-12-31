import type { IdTokenPayload } from './id-token';
import { arrayBufferToBase64Url, stringToArrayBuffer, generateRandomString, getJwaAlgorithm, jwaToHashName } from './crypto-utils';
import type { AccessTokenPayload } from './access-token';
import { DEFAULT_REQUESTABLE_CLAIMS, filterClaimsByScope, matchesRequestedClaimValue } from './userinfo';
import type { UserClaims, ClaimsParameter } from './userinfo';
import { parseAcrValues } from './acr';
import { TokenError, TokenErrorCode } from './token-error';

export type AcrResolver = (context: {
  userId: string;
  clientId: string;
  requestedAcrValues?: string;
  amr?: string[];
}) => Promise<{ acr: string; amr: string[] } | undefined>;

export interface AccessTokenAudienceInput {
  userInfoEndpoint?: string;
  requested?: string[];
  issuer: string;
}

export function buildAccessTokenAudience(input: AccessTokenAudienceInput): string[] {
  const { userInfoEndpoint, requested, issuer } = input;
  const members: string[] = [];
  if (userInfoEndpoint) {
    members.push(userInfoEndpoint);
  }
  if (requested) {
    members.push(...requested);
  }
  const deduped = [...new Set(members)];
  return deduped.length > 0 ? deduped : [issuer];
}

export interface IdTokenAudienceInput {
  clientId: string;
  additional?: string[];
}

export interface IdTokenAudienceResult {
  aud: string | string[];
  azp?: string;
}

export function buildIdTokenAudience(input: IdTokenAudienceInput): IdTokenAudienceResult {
  const { clientId, additional } = input;
  const deduped = [...new Set([clientId, ...(additional ?? [])])];
  if (deduped.length <= 1) {
    return { aud: clientId };
  }
  return { aud: deduped, azp: clientId };
}

export interface AccessTokenPayloadInput {
  issuer: string;
  subject: string;
  clientId: string;
  scope: string[];
  audience?: string[];
  expiresIn: number;
  issuedAt?: number;
  jti?: string;
  acr?: string;
}

export function buildAccessTokenPayload(
  input: AccessTokenPayloadInput,
): AccessTokenPayload {
  const { issuer, subject, clientId, scope, audience, expiresIn } = input;
  const issuedAt = input.issuedAt ?? Math.floor(Date.now() / 1000);

  return {
    iss: issuer,
    sub: subject,
    aud: buildAccessTokenAudience({ requested: audience, issuer }),
    exp: issuedAt + expiresIn,
    iat: issuedAt,
    jti: input.jti ?? generateRandomString(16),
    ...(scope.length > 0 ? { scope: scope.join(' ') } : {}),
    client_id: clientId,
    ...(input.acr !== undefined ? { acr: input.acr } : {}),
  };
}

export async function computeAtHash(
  accessToken: string,
  idTokenPrivateKey: CryptoKey,
): Promise<string> {
  return computeLeftHalfHash(accessToken, idTokenPrivateKey);
}

export async function computeCHash(
  code: string,
  idTokenPrivateKey: CryptoKey,
): Promise<string> {
  return computeLeftHalfHash(code, idTokenPrivateKey);
}

async function computeLeftHalfHash(value: string, idTokenPrivateKey: CryptoKey): Promise<string> {
  const hashName = jwaToHashName(getJwaAlgorithm(idTokenPrivateKey));
  const valueBytes = stringToArrayBuffer(value);
  const hashBuffer = await crypto.subtle.digest(hashName, valueBytes);
  const leftHalf = hashBuffer.slice(0, hashBuffer.byteLength / 2);
  return arrayBufferToBase64Url(leftHalf);
}

export interface ResolveAcrAmrInput {
  subject: string;
  clientId: string;
  acr?: string;
  amr?: string[];
  requestedAcrValues?: string;
  claims?: ClaimsParameter;
  loginAmr?: string[];
  acrResolver?: AcrResolver;
}

export interface ResolvedAcrAmr {
  acr?: string;
  amr?: string[];
}

export async function resolveAcrAmr(input: ResolveAcrAmrInput): Promise<ResolvedAcrAmr> {
  const { subject, clientId, acr, amr, requestedAcrValues, claims, loginAmr, acrResolver } = input;

  if (acr !== undefined || amr !== undefined) {
    return { acr, amr };
  }
  if (!acrResolver) {
    return { acr: undefined, amr: undefined };
  }

  const result = await acrResolver({
    userId: subject,
    clientId,
    requestedAcrValues: selectRequestedAcrValues(requestedAcrValues, claims),
    ...(loginAmr === undefined ? {} : { amr: loginAmr }),
  });

  return { acr: result?.acr, amr: result?.amr };
}

export function selectPreferredAcr(requestedAcrValues: string | undefined): string | undefined {
  if (requestedAcrValues === undefined) return undefined;
  return parseAcrValues(requestedAcrValues)[0];
}

export interface EssentialAcrRequest {
  values: string[];
}

export function extractEssentialAcrRequest(claims?: ClaimsParameter): EssentialAcrRequest | null {
  const entry = claims?.id_token?.['acr'];
  if (!entry || entry.essential !== true) return null;
  const values: string[] = [];
  if (typeof entry.value === 'string') values.push(entry.value);
  if (Array.isArray(entry.values)) {
    for (const candidate of entry.values) {
      if (typeof candidate === 'string') values.push(candidate);
    }
  }
  return values.length > 0 ? { values } : null;
}

export function requireEssentialAcrSatisfied(
  claims: ClaimsParameter | undefined,
  acr: string | undefined,
): void {
  const essential = extractEssentialAcrRequest(claims);
  if (essential === null) return;
  if (acr !== undefined && essential.values.includes(acr)) return;
  throw new TokenError(TokenErrorCode.InvalidGrant, 'The essential acr claim request could not be satisfied');
}

export function selectRequestedAcrValues(
  requestedAcrValues: string | undefined,
  claims: ClaimsParameter | undefined,
): string | undefined {
  if (requestedAcrValues !== undefined) return requestedAcrValues;

  const acrEntry = claims?.id_token?.['acr'];
  if (acrEntry && Array.isArray(acrEntry.values)) {
    const stringValues = acrEntry.values.filter((v): v is string => typeof v === 'string');
    if (stringValues.length > 0) {
      return stringValues.join(' ');
    }
  }
  return undefined;
}

export interface IdTokenPayloadInput {
  issuer: string;
  subject: string;
  clientId: string;
  scope: string[];
  expiresIn: number;
  issuedAt?: number;
  atHash?: string;
  cHash?: string;
  nonce?: string;
  authTime?: number;
  acr?: string;
  amr?: string[];
  idTokenAudiences?: string[];
  userClaims?: UserClaims;
}

export function buildIdTokenPayload(input: IdTokenPayloadInput): IdTokenPayload {
  const {
    issuer,
    subject,
    clientId,
    scope,
    expiresIn,
    atHash,
    cHash,
    nonce,
    authTime,
    acr,
    amr,
    idTokenAudiences,
    userClaims,
  } = input;
  const issuedAt = input.issuedAt ?? Math.floor(Date.now() / 1000);

  const payload: Record<string, unknown> = {};

  // [^core.token-response.1]
  if (userClaims) {
    Object.assign(payload, filterClaimsByScope(userClaims, scope));
  }

  payload.iss = issuer;
  payload.sub = subject;
  // [^core.token-response.2]
  const { aud, azp } = buildIdTokenAudience({ clientId, additional: idTokenAudiences });
  payload.aud = aud;
  if (azp !== undefined) {
    payload.azp = azp;
  }
  payload.exp = issuedAt + expiresIn;
  payload.iat = issuedAt;
  if (atHash !== undefined) {
    payload.at_hash = atHash;
  }
  if (cHash !== undefined) {
    payload.c_hash = cHash;
  }
  if (nonce !== undefined) {
    payload.nonce = nonce;
  }
  if (authTime !== undefined) {
    payload.auth_time = authTime;
  }
  if (acr !== undefined) {
    payload.acr = acr;
  }
  if (amr !== undefined) {
    payload.amr = amr;
  }

  return payload as IdTokenPayload;
}

const ID_TOKEN_OWN_CLAIMS: ReadonlySet<string> = new Set([
  'iss',
  'sub',
  'aud',
  'exp',
  'iat',
  'auth_time',
  'nonce',
  'acr',
  'amr',
  'azp',
  'at_hash',
  'c_hash',
]);

export function applyRequestedIdTokenClaims(
  payload: IdTokenPayload,
  userClaims: UserClaims | undefined,
  claimsParameter?: ClaimsParameter,
  allowedClaimNames: ReadonlySet<string> = DEFAULT_REQUESTABLE_CLAIMS,
): IdTokenPayload {
  const requested = claimsParameter?.id_token;
  if (userClaims === undefined || requested === undefined) return payload;

  const result: IdTokenPayload = { ...payload };
  for (const [claimName, entry] of Object.entries(requested)) {
    if (ID_TOKEN_OWN_CLAIMS.has(claimName)) continue;
    if (!allowedClaimNames.has(claimName)) continue;
    if (Object.prototype.hasOwnProperty.call(result, claimName)) continue;
    // [^core.token-response.3]
    if (!Object.prototype.hasOwnProperty.call(userClaims, claimName)) continue;

    const value = (userClaims as unknown as Record<string, unknown>)[claimName];
    if (value === undefined || value === null) continue;
    if (!matchesRequestedClaimValue(value, entry)) continue;

    result[claimName] = value;
  }
  return result;
}
