import { buildJoseHeader, signJwt } from './jwt';
import { getJwaAlgorithm } from './crypto-utils';
import { sanitizeErrorDescription } from './error-utils';

export enum UserInfoErrorCode {
  InvalidToken = 'invalid_token',
  InsufficientScope = 'insufficient_scope',
}

export class UserInfoError extends Error {
  public readonly error: UserInfoErrorCode;
  public readonly errorDescription: string;

  constructor(error: UserInfoErrorCode, errorDescription: string) {
    const sanitized = sanitizeErrorDescription(errorDescription);
    super(sanitized);
    this.name = 'UserInfoError';
    this.error = error;
    this.errorDescription = sanitized;
  }

  get statusCode(): number {
    return this.error === UserInfoErrorCode.InvalidToken ? 401 : 403;
  }
}

export interface AccessTokenInfo {
  sub: string;
  scope: string[];
  clientId: string;
  expiresAt: number;
  grantId?: string;
  iat?: number;
  nbf?: number;
  audience?: string[];
  issuer?: string;
  jti?: string;
  acr?: string;
  claims?: ClaimsParameter;
  transactionId?: string;
}

export interface AccessTokenResolver {
  findAccessToken(token: string): Promise<AccessTokenInfo | null>;
}

export interface AddressClaim {
  formatted?: string;
  street_address?: string;
  locality?: string;
  region?: string;
  postal_code?: string;
  country?: string;
}

export interface UserClaims {
  sub: string;
  name?: string;
  family_name?: string;
  given_name?: string;
  middle_name?: string;
  nickname?: string;
  preferred_username?: string;
  profile?: string;
  picture?: string;
  website?: string;
  gender?: string;
  birthdate?: string;
  zoneinfo?: string;
  locale?: string;
  updated_at?: number;
  email?: string;
  email_verified?: boolean;
  address?: AddressClaim;
  phone_number?: string;
  phone_number_verified?: boolean;
}

export interface UserClaimsResolver {
  findUserClaims(sub: string): Promise<UserClaims | null>;
}

export interface ClaimRequestEntry {
  essential?: boolean;
  value?: unknown;
  values?: unknown[];
  [key: string]: unknown;
}

export type ClaimRequestValue = ClaimRequestEntry | null;

export interface ClaimsParameter {
  userinfo?: Record<string, ClaimRequestValue>;
  id_token?: Record<string, ClaimRequestValue>;
}

export type UserInfoResponse = {
  sub: string;
} & Partial<Omit<UserClaims, 'sub'>>;

export const SCOPE_CLAIMS_MAP: Record<string, (keyof UserClaims)[]> = {
  profile: [
    'name',
    'family_name',
    'given_name',
    'middle_name',
    'nickname',
    'preferred_username',
    'profile',
    'picture',
    'website',
    'gender',
    'birthdate',
    'zoneinfo',
    'locale',
    'updated_at',
  ],
  email: ['email', 'email_verified'],
  address: ['address'],
  phone: ['phone_number', 'phone_number_verified'],
};

export const DEFAULT_REQUESTABLE_CLAIMS: ReadonlySet<string> = new Set([
  'sub',
  ...Object.values(SCOPE_CLAIMS_MAP).flat(),
]);

export function filterClaimsByScope(
  userClaims: UserClaims,
  scopes: string[]
): UserInfoResponse {
  const result: Record<string, unknown> = { sub: userClaims.sub };

  // [^core.userinfo.1]
  for (const scope of scopes) {
    const claimNames = SCOPE_CLAIMS_MAP[scope];
    if (!claimNames) continue;

    for (const claimName of claimNames) {
      const value = userClaims[claimName];
      if (value !== undefined && value !== null) {
        result[claimName] = value;
      }
    }
  }

  return result as UserInfoResponse;
}

function getRequestedClaimNames(claimsParameter?: ClaimsParameter): string[] {
  if (!claimsParameter?.userinfo) return [];
  return Object.keys(claimsParameter.userinfo);
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;

  // [^core.userinfo.2]
  if (typeof a === 'number' && typeof b === 'number') {
    return Number.isNaN(a) && Number.isNaN(b);
  }

  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
    return false;
  }

  const aIsArray = Array.isArray(a);
  const bIsArray = Array.isArray(b);
  if (aIsArray !== bIsArray) return false;

  if (aIsArray && bIsArray) {
    if (a.length !== b.length) return false;
    return a.every((item, index) => deepEqual(item, b[index]));
  }

  const aObj = a as Record<string, unknown>;
  const bObj = b as Record<string, unknown>;
  const aKeys = Object.keys(aObj);
  const bKeys = Object.keys(bObj);
  if (aKeys.length !== bKeys.length) return false;

  return aKeys.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(bObj, key) &&
      deepEqual(aObj[key], bObj[key])
  );
}

export function matchesRequestedClaimValue(
  actual: unknown,
  entry: ClaimRequestValue
): boolean {
  if (entry === null) return true;

  if (entry.value !== undefined) {
    return deepEqual(actual, entry.value);
  }

  if (Array.isArray(entry.values)) {
    return entry.values.some((candidate) => deepEqual(actual, candidate));
  }

  return true;
}

export async function resolveUserInfoAccessToken(
  accessToken: string | undefined,
  accessTokenResolver: AccessTokenResolver
): Promise<AccessTokenInfo> {
  if (!accessToken) {
    throw new UserInfoError(
      UserInfoErrorCode.InvalidToken,
      'Access token is required'
    );
  }

  const tokenInfo = await accessTokenResolver.findAccessToken(accessToken);
  if (!tokenInfo) {
    throw new UserInfoError(
      UserInfoErrorCode.InvalidToken,
      'Access token is invalid'
    );
  }

  return tokenInfo;
}

export function validateUserInfoTokenExpiration(
  tokenInfo: Pick<AccessTokenInfo, 'expiresAt'>,
  now: number = Math.floor(Date.now() / 1000)
): void {
  if (tokenInfo.expiresAt <= now) {
    throw new UserInfoError(
      UserInfoErrorCode.InvalidToken,
      'The access token expired'
    );
  }
}

export function validateUserInfoScope(tokenInfo: Pick<AccessTokenInfo, 'scope'>): void {
  if (!tokenInfo.scope.includes('openid')) {
    throw new UserInfoError(
      UserInfoErrorCode.InsufficientScope,
      'The openid scope is required'
    );
  }
}

export function validateUserInfoAudience(
  tokenInfo: Pick<AccessTokenInfo, 'audience'>,
  expectedAudience: string | undefined
): void {
  if (
    expectedAudience !== undefined &&
    (tokenInfo.audience === undefined || !tokenInfo.audience.includes(expectedAudience))
  ) {
    throw new UserInfoError(
      UserInfoErrorCode.InvalidToken,
      'The access token is not intended for the UserInfo endpoint'
    );
  }
}

export async function resolveUserInfoClaims(
  tokenInfo: Pick<AccessTokenInfo, 'sub'>,
  userClaimsResolver: UserClaimsResolver
): Promise<UserClaims> {
  const userClaims = await userClaimsResolver.findUserClaims(tokenInfo.sub);
  if (!userClaims) {
    throw new UserInfoError(
      UserInfoErrorCode.InvalidToken,
      'User not found for the given access token'
    );
  }

  return userClaims;
}

export function applyRequestedClaims(
  response: UserInfoResponse,
  userClaims: UserClaims,
  claimsParameter?: ClaimsParameter,
  allowedClaimNames: ReadonlySet<string> = DEFAULT_REQUESTABLE_CLAIMS
): UserInfoResponse {
  const result: Record<string, unknown> = { ...response };

  const requestedClaims = getRequestedClaimNames(claimsParameter);
  for (const claimName of requestedClaims) {
    if (claimName === 'sub') continue;
    if (!allowedClaimNames.has(claimName)) continue;
    // [^core.userinfo.3]
    if (!Object.prototype.hasOwnProperty.call(userClaims, claimName)) continue;

    const value = (userClaims as unknown as Record<string, unknown>)[claimName];
    if (value === undefined || value === null) continue;

    const entry = claimsParameter?.userinfo?.[claimName] ?? null;
    if (!matchesRequestedClaimValue(value, entry)) continue;

    result[claimName] = value;
  }

  return result as UserInfoResponse;
}

export interface UserInfoJwtOptions {
  issuer: string;
  audience: string;
  privateKey: CryptoKey;
  keyId?: string;
  expiresIn?: number;
}

const DEFAULT_USERINFO_JWT_EXPIRES_IN = 3600;

export async function generateUserInfoJwt(
  userInfoResponse: UserInfoResponse,
  options: UserInfoJwtOptions,
): Promise<string> {
  const { issuer, audience, privateKey, keyId, expiresIn } = options;

  const now = Math.floor(Date.now() / 1000);
  const ttl = expiresIn ?? DEFAULT_USERINFO_JWT_EXPIRES_IN;

  const header = buildJoseHeader(getJwaAlgorithm(privateKey), 'JWT', keyId);

  const payload: Record<string, unknown> = {
    ...userInfoResponse,
    iss: issuer,
    aud: audience,
    iat: now,
    exp: now + ttl,
  };

  return signJwt(header, payload, privateKey);
}
