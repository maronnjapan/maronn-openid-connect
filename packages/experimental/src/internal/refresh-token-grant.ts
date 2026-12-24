import { TokenError, TokenErrorCode } from './token-error.js';
import type { AuthenticationSessionResolver } from './authentication-session.js';
import type {
  RefreshTokenInfo,
  RefreshTokenResolver,
  TokenRequestParams,
} from './token-request.js';

export interface ResolvedRefreshToken {
  refreshToken: string;
  refreshTokenInfo: RefreshTokenInfo;
}

export async function resolveRefreshToken(
  params: Pick<TokenRequestParams, 'refresh_token'>,
  refreshTokenResolver: Pick<RefreshTokenResolver, 'resolve'> | undefined,
): Promise<ResolvedRefreshToken> {
  const refreshToken = requireRefreshToken(params.refresh_token);

  if (!refreshTokenResolver) {
    throw new TokenError(
      TokenErrorCode.InvalidRequest,
      'Refresh token resolver not provided'
    );
  }

  const refreshTokenInfo = requireStoredRefreshToken(
    await refreshTokenResolver.resolve(refreshToken),
  );

  return { refreshToken, refreshTokenInfo };
}

export async function validateRefreshTokenUnused(
  refreshTokenInfo: Pick<RefreshTokenInfo, 'used' | 'grantId'>,
  refreshTokenResolver: Pick<RefreshTokenResolver, 'revokeTokensByGrantId'>,
): Promise<void> {
  const used = refreshTokenInfo.used;
  if (!used) {
    return;
  }

  if (refreshTokenResolver.revokeTokensByGrantId) {
    await refreshTokenResolver.revokeTokensByGrantId(refreshTokenInfo.grantId);
  }
  validateRefreshTokenNotUsed(used);
}

export function validateRefreshTokenClient(
  refreshTokenInfo: Pick<RefreshTokenInfo, 'clientId'>,
  authenticatedClientId: string,
): void {
  if (refreshTokenInfo.clientId !== authenticatedClientId) {
    throw new TokenError(
      TokenErrorCode.InvalidGrant,
      'Refresh token was issued to a different client'
    );
  }
}

export function validateRefreshTokenExpiration(
  refreshTokenInfo: Pick<RefreshTokenInfo, 'expiresAt'>,
  currentTime: number = Math.floor(Date.now() / 1000),
): void {
  if (refreshTokenInfo.expiresAt <= currentTime) {
    throw new TokenError(
      TokenErrorCode.InvalidGrant,
      'Refresh token has expired'
    );
  }
}

export async function validateRefreshTokenSession(
  refreshTokenInfo: Pick<RefreshTokenInfo, 'sessionId' | 'subject'>,
  sessionResolver: AuthenticationSessionResolver | undefined,
): Promise<void> {
  const { sessionId } = refreshTokenInfo;
  if (sessionId === undefined) {
    return;
  }

  if (!sessionResolver) {
    throw new TokenError(
      TokenErrorCode.InvalidGrant,
      'Authentication session resolver not provided'
    );
  }

  const session = requireRefreshTokenSession(
    await sessionResolver.findSession(sessionId),
  );
  validateRefreshTokenSessionSubject(session.subject, refreshTokenInfo.subject);
}

export function requireRefreshToken(refreshToken: string | undefined): string {
  if (!refreshToken) {
    throw new TokenError(
      TokenErrorCode.InvalidRequest,
      'Missing required parameter: refresh_token'
    );
  }
  return refreshToken;
}

export function requireStoredRefreshToken<T>(refreshTokenInfo: T | null | undefined): T {
  if (!refreshTokenInfo) {
    throw new TokenError(
      TokenErrorCode.InvalidGrant,
      'Refresh token not found'
    );
  }
  return refreshTokenInfo;
}

export function validateRefreshTokenNotUsed(used: boolean | undefined): void {
  if (!used) return;
  throw new TokenError(
    TokenErrorCode.InvalidGrant,
    'Refresh token has already been used'
  );
}

export function requireRefreshTokenSession<T>(session: T | null | undefined): T {
  if (!session) {
    throw new TokenError(
      TokenErrorCode.InvalidGrant,
      'The authentication session bound to this refresh token has ended'
    );
  }
  return session;
}

export function validateRefreshTokenSessionSubject(
  sessionSubject: string,
  refreshTokenSubject: string,
): void {
  if (sessionSubject !== refreshTokenSubject) {
    throw new TokenError(
      TokenErrorCode.InvalidGrant,
      'The authentication session bound to this refresh token belongs to another subject'
    );
  }
}
