import type { AccessTokenInfo } from './userinfo';
import type { RefreshTokenInfo, TokenClientInfo } from './token-request';
import { sanitizeErrorDescription } from './error-utils';
import { isPublicTokenClient } from './client-auth';

export enum IntrospectionErrorCode {
  InvalidRequest = 'invalid_request',
  InvalidClient = 'invalid_client',
}

export class IntrospectionError extends Error {
  public readonly error: IntrospectionErrorCode;
  public readonly errorDescription: string;

  constructor(error: IntrospectionErrorCode, errorDescription: string) {
    const sanitized = sanitizeErrorDescription(errorDescription);
    super(sanitized);
    this.name = 'IntrospectionError';
    this.error = error;
    this.errorDescription = sanitized;
  }

  get statusCode(): number {
    return this.error === IntrospectionErrorCode.InvalidClient ? 401 : 400;
  }

  get wwwAuthenticate(): string | undefined {
    if (this.error === IntrospectionErrorCode.InvalidClient) {
      return 'Basic realm="Client Authentication"';
    }
    return undefined;
  }
}

export interface IntrospectionAccessTokenResolver {
  findAccessToken(token: string): Promise<AccessTokenInfo | null>;
}

export interface IntrospectionRefreshTokenResolver {
  resolve(token: string): Promise<RefreshTokenInfo | null>;
}

export type IntrospectionResponse =
  | { active: false }
  | {
      active: true;
      scope?: string;
      client_id?: string;
      token_type?: 'Bearer' | 'refresh_token';
      exp?: number;
      iat?: number;
      nbf?: number;
      sub?: string;
      aud?: string | string[];
      iss?: string;
      jti?: string;
      acr?: string;
    };

export const INACTIVE_INTROSPECTION_RESPONSE: IntrospectionResponse = { active: false };

export type ResolvedIntrospectionToken =
  | { tokenType: 'access_token'; accessToken: AccessTokenInfo }
  | { tokenType: 'refresh_token'; refreshToken: RefreshTokenInfo };

export interface ResolveIntrospectionTokenOptions {
  token: string;
  tokenTypeHint?: string;
  accessTokenResolver: IntrospectionAccessTokenResolver;
  refreshTokenResolver?: IntrospectionRefreshTokenResolver;
}

export function isAccessTokenActive(
  expiresAt: number,
  notBefore: number | undefined,
  now: number,
): boolean {
  if (expiresAt <= now) return false;
  // [^core.introspection.1]
  if (notBefore !== undefined && notBefore > now) return false;
  return true;
}

export function isRefreshTokenActive(
  expiresAt: number,
  used: boolean | undefined,
  now: number,
): boolean {
  if (used) return false;
  if (expiresAt <= now) return false;
  return true;
}

function buildAccessTokenResponse(info: AccessTokenInfo): IntrospectionResponse {
  const res: Extract<IntrospectionResponse, { active: true }> = {
    active: true,
    ...(info.scope.length > 0 ? { scope: info.scope.join(' ') } : {}),
    client_id: info.clientId,
    token_type: 'Bearer',
    sub: info.sub,
    exp: info.expiresAt,
  };
  if (info.iat !== undefined) res.iat = info.iat;
  // [^core.introspection.2]
  if (info.nbf !== undefined) res.nbf = info.nbf;
  if (info.audience !== undefined && info.audience.length > 0) {
    res.aud = info.audience;
  }
  if (info.issuer !== undefined) res.iss = info.issuer;
  if (info.jti !== undefined) res.jti = info.jti;
  // [^core.introspection.3]
  if (info.acr !== undefined) res.acr = info.acr;
  return res;
}

function buildRefreshTokenResponse(info: RefreshTokenInfo): IntrospectionResponse {
  const res: Extract<IntrospectionResponse, { active: true }> = {
    active: true,
    scope: info.scope.join(' '),
    client_id: info.clientId,
    token_type: 'refresh_token',
    sub: info.subject,
    exp: info.expiresAt,
  };
  if (info.iat !== undefined) res.iat = info.iat;
  if (info.issuer !== undefined) res.iss = info.issuer;
  return res;
}

export function requireIntrospectionToken(params: { token?: string }): string {
  if (!params.token) {
    throw new IntrospectionError(
      IntrospectionErrorCode.InvalidRequest,
      'Missing required parameter: token',
    );
  }
  return params.token;
}

export function requireIntrospectionClient(authenticatedClientId: string): string {
  if (!authenticatedClientId) {
    throw new IntrospectionError(
      IntrospectionErrorCode.InvalidClient,
      'Client authentication required',
    );
  }
  return authenticatedClientId;
}

export function requireConfidentialIntrospectionCaller(
  client: Pick<TokenClientInfo, 'tokenEndpointAuthMethods'>,
): void {
  // [^core.introspection.4]
  if (isPublicTokenClient(client)) {
    throw new IntrospectionError(
      IntrospectionErrorCode.InvalidClient,
      'Introspection requires an authenticated confidential client',
    );
  }
}

export async function resolveIntrospectionToken(
  options: ResolveIntrospectionTokenOptions,
): Promise<ResolvedIntrospectionToken | null> {
  const { token, tokenTypeHint, accessTokenResolver, refreshTokenResolver } = options;
  const refreshFirst = tokenTypeHint === 'refresh_token';

  if (refreshFirst && refreshTokenResolver) {
    const rt = await refreshTokenResolver.resolve(token);
    if (rt) return { tokenType: 'refresh_token', refreshToken: rt };
    const at = await accessTokenResolver.findAccessToken(token);
    if (at) return { tokenType: 'access_token', accessToken: at };
    return null;
  }

  const at = await accessTokenResolver.findAccessToken(token);
  if (at) return { tokenType: 'access_token', accessToken: at };
  if (refreshTokenResolver) {
    const rt = await refreshTokenResolver.resolve(token);
    if (rt) return { tokenType: 'refresh_token', refreshToken: rt };
  }
  return null;
}

export function isIntrospectionTokenActive(
  resolved: ResolvedIntrospectionToken,
  now: number = Math.floor(Date.now() / 1000),
): boolean {
  return resolved.tokenType === 'access_token'
    ? isAccessTokenActive(resolved.accessToken.expiresAt, resolved.accessToken.nbf, now)
    : isRefreshTokenActive(resolved.refreshToken.expiresAt, resolved.refreshToken.used, now);
}

export function buildIntrospectionResponse(
  resolved: ResolvedIntrospectionToken,
): IntrospectionResponse {
  return resolved.tokenType === 'access_token'
    ? buildAccessTokenResponse(resolved.accessToken)
    : buildRefreshTokenResponse(resolved.refreshToken);
}
