import type { AccessTokenInfo } from './userinfo.js';
import type { RefreshTokenInfo } from './token-request.js';
import { sanitizeErrorDescription } from './error-utils.js';

export enum RevocationErrorCode {
  InvalidRequest = 'invalid_request',
  InvalidClient = 'invalid_client',
  InvalidGrant = 'invalid_grant',
}

export class RevocationError extends Error {
  public readonly error: RevocationErrorCode;
  public readonly errorDescription: string;

  constructor(error: RevocationErrorCode, errorDescription: string) {
    const sanitized = sanitizeErrorDescription(errorDescription);
    super(sanitized);
    this.name = 'RevocationError';
    this.error = error;
    this.errorDescription = sanitized;
  }

  get statusCode(): number {
    return this.error === RevocationErrorCode.InvalidClient ? 401 : 400;
  }

  get wwwAuthenticate(): string | undefined {
    if (this.error === RevocationErrorCode.InvalidClient) {
      return 'Basic realm="Client Authentication"';
    }
    return undefined;
  }
}

export interface RevocationTokenResolvers {
  findAccessToken(token: string): Promise<AccessTokenInfo | null>;
  revokeAccessToken(token: string): Promise<void>;
  findRefreshToken?(token: string): Promise<RefreshTokenInfo | null>;
  revokeRefreshToken?(token: string): Promise<void>;
  revokeAccessTokensByGrantId?(grantId: string): Promise<void>;
}

export type ResolvedRevocationToken =
  | { tokenType: 'access_token'; accessToken: AccessTokenInfo }
  | { tokenType: 'refresh_token'; refreshToken: RefreshTokenInfo };

export interface ResolveRevocationTargetOptions {
  token: string;
  tokenTypeHint?: string;
  resolvers: RevocationTokenResolvers;
}

export function requireRevocationToken(params: { token?: string }): string {
  if (!params.token) {
    throw new RevocationError(
      RevocationErrorCode.InvalidRequest,
      'Missing required parameter: token',
    );
  }
  return params.token;
}

export function requireRevocationClient(authenticatedClientId: string): string {
  if (!authenticatedClientId) {
    throw new RevocationError(
      RevocationErrorCode.InvalidClient,
      'Client authentication required',
    );
  }
  return authenticatedClientId;
}

export async function resolveRevocationTarget(
  options: ResolveRevocationTargetOptions,
): Promise<ResolvedRevocationToken | null> {
  const { token, tokenTypeHint, resolvers } = options;

  const findRefresh = resolvers.findRefreshToken;
  const canRevokeRefresh = findRefresh !== undefined && resolvers.revokeRefreshToken !== undefined;

  const resolveAccess = async (): Promise<ResolvedRevocationToken | null> => {
    const info = await resolvers.findAccessToken(token);
    return info ? { tokenType: 'access_token', accessToken: info } : null;
  };

  const resolveRefresh = async (): Promise<ResolvedRevocationToken | null> => {
    if (!canRevokeRefresh || !findRefresh) return null;
    const info = await findRefresh(token);
    return info ? { tokenType: 'refresh_token', refreshToken: info } : null;
  };

  if (tokenTypeHint === 'refresh_token') {
    return (await resolveRefresh()) ?? (await resolveAccess());
  }
  return (await resolveAccess()) ?? (await resolveRefresh());
}

export function validateRevocationTokenClient(
  resolved: ResolvedRevocationToken,
  authenticatedClientId: string,
): void {
  const clientId =
    resolved.tokenType === 'access_token'
      ? resolved.accessToken.clientId
      : resolved.refreshToken.clientId;

  if (clientId !== authenticatedClientId) {
    throw new RevocationError(
      RevocationErrorCode.InvalidGrant,
      'Token was not issued to the requesting client',
    );
  }
}

export async function revokeResolvedToken(
  token: string,
  resolved: ResolvedRevocationToken,
  resolvers: RevocationTokenResolvers,
): Promise<void> {
  if (resolved.tokenType === 'access_token') {
    await resolvers.revokeAccessToken(token);
    return;
  }
  await resolvers.revokeRefreshToken?.(token);
}

export async function revokeGrantAccessTokens(
  resolved: ResolvedRevocationToken,
  resolvers: RevocationTokenResolvers,
): Promise<void> {
  if (resolved.tokenType !== 'refresh_token') return;
  await resolvers.revokeAccessTokensByGrantId?.(resolved.refreshToken.grantId);
}
