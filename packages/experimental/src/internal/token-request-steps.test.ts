/**
 * core の `token-request-steps.test.ts` から、`./refresh-token-grant.ts` に写した関数のテストを写した。
 *
 * core のこれらのテストを直したときは、ここも同じように直すかを確かめる。
 */
import { describe, it, expect } from 'vitest';
import {
  resolveRefreshToken,
  validateRefreshTokenExpiration,
  validateRefreshTokenSession,
  validateRefreshTokenUnused,
  requireRefreshToken,
  requireStoredRefreshToken,
  validateRefreshTokenNotUsed,
  requireRefreshTokenSession,
  validateRefreshTokenSessionSubject,
} from './refresh-token-grant.js';
import { TokenError, TokenErrorCode } from './token-error.js';
import type {
  AuthenticationSessionInfo,
  AuthenticationSessionResolver,
} from './authentication-session.js';
import type { RefreshTokenInfo, RefreshTokenResolver } from './token-request.js';

const defaultRefreshToken: RefreshTokenInfo = {
  subject: 'subject-123',
  clientId: 'client123',
  scope: ['openid', 'profile', 'offline_access'],
  expiresAt: 1_700_000_100,
  used: false,
  grantId: 'grant-123',
  originalIssuedAt: 1_699_000_000,
  lastUsedAt: 1_699_999_900,
  audience: ['https://api.example.org'],
  authTime: 1_699_999_000,
  nonce: 'nonce-123',
  acr: 'urn:example:loa:2',
  amr: ['pwd', 'otp'],
  azp: 'client123',
};

// Helper: capture the TokenError thrown by a sync step (undefined if none)
function captureError(fn: () => unknown): TokenError | undefined {
  try {
    fn();
    return undefined;
  } catch (e) {
    return e as TokenError;
  }
}

describe('resolveRefreshToken', () => {
  it('should return the token value and resolved refresh token', async () => {
    const resolver: RefreshTokenResolver = {
      resolve: async (token) =>
        token === 'refresh-token' ? defaultRefreshToken : null,
      revokeRefreshToken: async () => {},
    };

    const result = await resolveRefreshToken(
      { grant_type: 'refresh_token', refresh_token: 'refresh-token' },
      resolver
    );

    expect(result).toEqual({
      refreshToken: 'refresh-token',
      refreshTokenInfo: defaultRefreshToken,
    });
  });
});

describe('validateRefreshTokenUnused', () => {
  it('should revoke the grant and reject a reused refresh token', async () => {
    let revokedGrantId: string | undefined;
    const resolver: RefreshTokenResolver = {
      resolve: async () => defaultRefreshToken,
      revokeRefreshToken: async () => {},
      revokeTokensByGrantId: async (grantId) => {
        revokedGrantId = grantId;
      },
    };

    const error = await validateRefreshTokenUnused(
      { ...defaultRefreshToken, used: true },
      resolver
    ).catch((e: unknown) => e);

    expect(revokedGrantId).toBe('grant-123');
    expect(error).toMatchObject({
      error: TokenErrorCode.InvalidGrant,
      errorDescription: 'Refresh token has already been used',
    });
  });
});

describe('validateRefreshTokenExpiration', () => {
  it('should reject when expiresAt equals the current time', () => {
    const error = captureError(() =>
      validateRefreshTokenExpiration(defaultRefreshToken, 1_700_000_100)
    );

    expect(error).toMatchObject({
      error: TokenErrorCode.InvalidGrant,
      errorDescription: 'Refresh token has expired',
    });
  });
});

// OIDC Core 1.0 §11: offline_access は「End-User が居なくても（not logged in）」使える
// Refresh Token を要求する scope。§11 末尾が明示するとおり Refresh Token の利用は
// offline_access 専用ではなく、AS は他の文脈でも発行してよい（MAY grant Refresh Tokens
// in other contexts）。本実装はその「他の文脈」を online refresh token として扱い、
// 発行元の認証セッションへ束縛する。セッションが終われば RT も使えなくなる。
describe('validateRefreshTokenSession', () => {
  // offline_access なし = online refresh token。sessionId で認証セッションへ束縛する。
  const onlineRefreshToken: RefreshTokenInfo = {
    ...defaultRefreshToken,
    scope: ['openid', 'profile'],
    sessionId: 'session-abc',
  };

  // offline_access あり = offline refresh token。sessionId を持たない。
  const offlineRefreshToken: RefreshTokenInfo = {
    ...defaultRefreshToken,
    sessionId: undefined,
  };

  function createSessionResolver(
    sessions: Record<string, AuthenticationSessionInfo>,
  ): AuthenticationSessionResolver {
    return {
      findSession: async (sessionId: string) => sessions[sessionId] ?? null,
    };
  }

  it('should accept an offline refresh token without consulting the session resolver', async () => {
    let lookups = 0;
    const resolver: AuthenticationSessionResolver = {
      findSession: async () => {
        lookups += 1;
        return null;
      },
    };

    await validateRefreshTokenSession(offlineRefreshToken, resolver);

    expect(lookups).toBe(0);
  });

  it('should accept an offline refresh token when no session resolver is configured', async () => {
    const error = await validateRefreshTokenSession(offlineRefreshToken, undefined)
      .then(() => undefined)
      .catch((e: unknown) => e);

    expect(error).toBe(undefined);
  });

  it('should accept an online refresh token while its authentication session is alive', async () => {
    const resolver = createSessionResolver({
      'session-abc': { subject: 'subject-123', authTime: 1_699_999_000 },
    });

    const error = await validateRefreshTokenSession(onlineRefreshToken, resolver)
      .then(() => undefined)
      .catch((e: unknown) => e);

    expect(error).toBe(undefined);
  });

  it('should reject an online refresh token after its authentication session ended', async () => {
    const resolver = createSessionResolver({});

    const error = await validateRefreshTokenSession(onlineRefreshToken, resolver)
      .catch((e: unknown) => e);

    expect(error).toMatchObject({
      error: TokenErrorCode.InvalidGrant,
      errorDescription: 'The authentication session bound to this refresh token has ended',
    });
  });

  it('should reject an online refresh token when the session now belongs to another subject', async () => {
    const resolver = createSessionResolver({
      'session-abc': { subject: 'other-subject', authTime: 1_699_999_000 },
    });

    const error = await validateRefreshTokenSession(onlineRefreshToken, resolver)
      .catch((e: unknown) => e);

    expect(error).toMatchObject({
      error: TokenErrorCode.InvalidGrant,
      errorDescription: 'The authentication session bound to this refresh token belongs to another subject',
    });
  });

  it('should reject an online refresh token when no session resolver is configured', async () => {
    // fail-closed: セッションを確認できないなら、束縛が生きている保証が無い。
    const error = await validateRefreshTokenSession(onlineRefreshToken, undefined)
      .catch((e: unknown) => e);

    expect(error).toMatchObject({
      error: TokenErrorCode.InvalidGrant,
      errorDescription: 'Authentication session resolver not provided',
    });
  });
});

describe('requireRefreshToken', () => {
  it('should return the refresh token', () => {
    expect(requireRefreshToken('refresh-token')).toBe('refresh-token');
  });

  it('should reject an empty refresh token', () => {
    expect(() => requireRefreshToken('')).toThrow('Missing required parameter: refresh_token');
  });
});

describe('requireStoredRefreshToken', () => {
  it('should return the stored record', () => {
    expect(requireStoredRefreshToken({ subject: 'user-1' })).toEqual({ subject: 'user-1' });
  });

  it('should reject a token that the store did not find', () => {
    expect(() => requireStoredRefreshToken(null)).toThrow(
      expect.objectContaining({
        error: 'invalid_grant',
        errorDescription: 'Refresh token not found',
      }),
    );
  });
});

describe('validateRefreshTokenNotUsed', () => {
  it('should accept an unused token', () => {
    expect(validateRefreshTokenNotUsed(false)).toBeUndefined();
  });

  it('should reject a rotated token', () => {
    expect(() => validateRefreshTokenNotUsed(true)).toThrow(
      'Refresh token has already been used',
    );
  });
});

describe('validateRefreshTokenUnused with a minimal resolver', () => {
  it('should revoke the grant before rejecting reuse', async () => {
    const revoked: string[] = [];
    await expect(
      validateRefreshTokenUnused(
        { used: true, grantId: 'grant-1' },
        {
          async revokeTokensByGrantId(grantId: string) {
            revoked.push(grantId);
          },
        },
      ),
    ).rejects.toThrow('Refresh token has already been used');
    expect(revoked).toEqual(['grant-1']);
  });
});

describe('requireRefreshTokenSession', () => {
  it('should return the session', () => {
    expect(requireRefreshTokenSession({ subject: 'user-1' })).toEqual({ subject: 'user-1' });
  });

  it('should reject an ended session', () => {
    expect(() => requireRefreshTokenSession(null)).toThrow(
      expect.objectContaining({
        error: 'invalid_grant',
        errorDescription: 'The authentication session bound to this refresh token has ended',
      }),
    );
  });
});

describe('validateRefreshTokenSessionSubject', () => {
  it('should accept the same subject', () => {
    expect(validateRefreshTokenSessionSubject('user-1', 'user-1')).toBeUndefined();
  });

  it('should reject a different subject', () => {
    expect(() => validateRefreshTokenSessionSubject('user-2', 'user-1')).toThrow(
      expect.objectContaining({
        error: 'invalid_grant',
        errorDescription:
          'The authentication session bound to this refresh token belongs to another subject',
      }),
    );
  });
});
