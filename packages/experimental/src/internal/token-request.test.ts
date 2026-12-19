/**
 * core の `token-request.test.ts` から、`./refresh-token-grant.ts` に写した関数と、`./token-error.ts` の `TokenError` のテストを写した。
 *
 * core のこれらのテストを直したときは、ここも同じように直すかを確かめる。
 */
import { describe, it, expect } from 'vitest';
import type { RefreshTokenInfo, RefreshTokenResolver } from './token-request.js';
import {
  resolveRefreshToken,
  validateRefreshTokenClient,
  validateRefreshTokenExpiration,
  validateRefreshTokenUnused,
} from './refresh-token-grant.js';
import { TokenError, TokenErrorCode } from './token-error.js';

// --- Helper: 同期ステップが投げた例外を取り出す（投げなければ undefined） ---
function captureError(fn: () => unknown): unknown {
  try {
    fn();
    return undefined;
  } catch (e) {
    return e;
  }
}

// --- Helper: 非同期ステップが投げた例外を取り出す（投げなければ undefined） ---
async function captureAsyncError(fn: () => Promise<unknown>): Promise<unknown> {
  try {
    await fn();
    return undefined;
  } catch (e) {
    return e;
  }
}

// --- Helper: ステップ関数の既定 currentTime と同じ時計（Unix epoch 秒） ---
function nowInSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

// --- Fixture: client-123 に発行された、未使用・有効期限内・offline_access なしの refresh token ---
function createRefreshTokenInfo(
  overrides: Partial<RefreshTokenInfo> = {},
): RefreshTokenInfo {
  return {
    subject: 'user-123',
    clientId: 'client-123',
    scope: ['openid', 'profile'],
    expiresAt: nowInSeconds() + 3600,
    used: false,
    grantId: 'grant-rt-001',
    authTime: 1_699_990_000,
    originalIssuedAt: 1_699_990_000,
    ...overrides,
  };
}

function createRefreshTokenResolver(
  tokens: Record<string, RefreshTokenInfo> = {},
  overrides: Partial<RefreshTokenResolver> = {},
): RefreshTokenResolver {
  return {
    resolve: async (token: string) => tokens[token] ?? null,
    revokeRefreshToken: async () => {},
    ...overrides,
  };
}

describe('resolveRefreshToken', () => {
  it('should reject missing refresh_token parameter', async () => {
    const error = await captureAsyncError(() =>
      resolveRefreshToken(
        { grant_type: 'refresh_token' },
        createRefreshTokenResolver({ 'valid-refresh-token': createRefreshTokenInfo() }),
      ),
    );

    expect(error).toBeInstanceOf(TokenError);
    expect(error).toMatchObject({
      error: TokenErrorCode.InvalidRequest,
      errorDescription: 'Missing required parameter: refresh_token',
    });
  });

  it('should reject when refreshTokenResolver is not provided', async () => {
    const error = await captureAsyncError(() =>
      resolveRefreshToken(
        { grant_type: 'refresh_token', refresh_token: 'valid-refresh-token' },
        undefined,
      ),
    );

    expect(error).toBeInstanceOf(TokenError);
    expect(error).toMatchObject({
      error: TokenErrorCode.InvalidRequest,
      errorDescription: 'Refresh token resolver not provided',
    });
  });

  it('should reject when refresh token is not found', async () => {
    const error = await captureAsyncError(() =>
      resolveRefreshToken(
        { grant_type: 'refresh_token', refresh_token: 'not-existing-token' },
        createRefreshTokenResolver({ 'valid-refresh-token': createRefreshTokenInfo() }),
      ),
    );

    expect(error).toBeInstanceOf(TokenError);
    expect(error).toMatchObject({
      error: TokenErrorCode.InvalidGrant,
      errorDescription: 'Refresh token not found',
    });
  });
});

describe('validateRefreshTokenUnused', () => {
  // revokeTokensByGrantId は optional なので、未提供の resolver でも使用済みの RT は拒否する
  it('should reject when refresh token has already been used', async () => {
    const error = await captureAsyncError(() =>
      validateRefreshTokenUnused(
        createRefreshTokenInfo({ used: true }),
        createRefreshTokenResolver(),
      ),
    );

    expect(error).toBeInstanceOf(TokenError);
    expect(error).toMatchObject({
      error: TokenErrorCode.InvalidGrant,
      errorDescription: 'Refresh token has already been used',
    });
  });

  // OAuth 2.1 Section 4.3.1 のローテーションは、新トークン保存成功後に呼び出し側が
  // 旧 RT を失効する責務を負う。使用済み判定のステップは未使用の RT を失効しない。
  it('should not revoke an unused refresh token (rotation handled by caller)', async () => {
    const revokedTokens: string[] = [];
    const revokedGrantIds: string[] = [];
    const resolver = createRefreshTokenResolver({}, {
      revokeRefreshToken: async (token: string) => {
        revokedTokens.push(token);
      },
      revokeTokensByGrantId: async (grantId: string) => {
        revokedGrantIds.push(grantId);
      },
    });

    await expect(
      validateRefreshTokenUnused(createRefreshTokenInfo(), resolver),
    ).resolves.toBeUndefined();

    expect(revokedTokens).toEqual([]);
    expect(revokedGrantIds).toEqual([]);
  });

  // T-003: refresh token 再利用検知時は同 grant の AT/RT を全失効する
  // (OAuth 2.1 Section 4.3.1 SHOULD)
  describe('Refresh token reuse cascade revocation', () => {
    it('should call revokeTokensByGrantId when used refresh token is detected', async () => {
      const revokedGrantIds: string[] = [];
      const resolver = createRefreshTokenResolver({}, {
        revokeTokensByGrantId: async (grantId: string) => {
          revokedGrantIds.push(grantId);
        },
      });

      const error = await captureAsyncError(() =>
        validateRefreshTokenUnused(
          createRefreshTokenInfo({ used: true, grantId: 'grant-compromised' }),
          resolver,
        ),
      );

      expect(error).toBeInstanceOf(TokenError);
      expect(revokedGrantIds).toEqual(['grant-compromised']);
    });
  });
});

describe('validateRefreshTokenClient', () => {
  it('should accept a refresh token issued to the authenticated client', () => {
    expect(() =>
      validateRefreshTokenClient(createRefreshTokenInfo(), 'client-123'),
    ).not.toThrow();
  });

  it('should reject when refresh token was issued to a different client', () => {
    const error = captureError(() =>
      validateRefreshTokenClient(
        createRefreshTokenInfo({ clientId: 'other-client' }),
        'client-123',
      ),
    );

    expect(error).toBeInstanceOf(TokenError);
    expect(error).toMatchObject({
      error: TokenErrorCode.InvalidGrant,
      errorDescription: 'Refresh token was issued to a different client',
    });
  });

  // RFC 6749 §3.2.1: public clients have no client_secret. The refresh token is still
  // bound to the client_id that client authentication (the `none` method) produced.
  describe('public client', () => {
    // RFC 6749 §6: the refresh token MUST be bound to the public client it was issued to.
    it('should reject refresh token bound to a different public client', () => {
      const error = captureError(() =>
        validateRefreshTokenClient(
          createRefreshTokenInfo({ clientId: 'other-public-client' }),
          'client-123',
        ),
      );

      expect(error).toMatchObject({
        error: TokenErrorCode.InvalidGrant,
        errorDescription: 'Refresh token was issued to a different client',
      });
    });
  });
});

// currentTime を省略し、既定値（現在時刻の Unix epoch 秒）で判定させる。
describe('validateRefreshTokenExpiration', () => {
  it('should accept a refresh token that has not expired yet', () => {
    const now = nowInSeconds();

    expect(() =>
      validateRefreshTokenExpiration(
        createRefreshTokenInfo({ expiresAt: now + 3600 }),
      ),
    ).not.toThrow();
  });

  it('should reject when refresh token has expired', () => {
    const now = nowInSeconds();

    const error = captureError(() =>
      validateRefreshTokenExpiration(
        createRefreshTokenInfo({ expiresAt: now - 100 }),
      ),
    );

    expect(error).toBeInstanceOf(TokenError);
    expect(error).toMatchObject({
      error: TokenErrorCode.InvalidGrant,
      errorDescription: 'Refresh token has expired',
    });
  });

  // RFC 7519 §4.1.4 (on-or-after): expiresAt === now must be treated as expired,
  // matching the authorization-code boundary (no <-vs-<= mismatch between grants).
  it('should reject a refresh token whose expiresAt equals now', () => {
    const now = nowInSeconds();

    const error = captureError(() =>
      validateRefreshTokenExpiration(createRefreshTokenInfo({ expiresAt: now })),
    );

    expect(error).toMatchObject({
      error: TokenErrorCode.InvalidGrant,
      errorDescription: 'Refresh token has expired',
    });
  });
});

describe('TokenError', () => {
  it('should have correct error code', () => {
    const error = new TokenError(TokenErrorCode.InvalidGrant, 'Invalid grant');
    expect(error.error).toBe('invalid_grant');
  });

  it('should have error description', () => {
    const error = new TokenError(TokenErrorCode.InvalidClient, 'Client not found');
    expect(error.errorDescription).toBe('Client not found');
  });

  it('should extend Error', () => {
    const error = new TokenError(TokenErrorCode.InvalidRequest, 'Bad request');
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('Bad request');
  });

  it('should have correct HTTP status for invalid_client', () => {
    const error = new TokenError(TokenErrorCode.InvalidClient, 'Client not found');
    expect(error.statusCode).toBe(401);
  });

  it('should have HTTP status 400 for other errors', () => {
    const error = new TokenError(TokenErrorCode.InvalidGrant, 'Bad grant');
    expect(error.statusCode).toBe(400);
  });

  describe('WWW-Authenticate header', () => {
    // RFC 6750 Section 3 / OAuth 2.1 Section 5.2: 401 responses MUST include WWW-Authenticate
    it('should return WWW-Authenticate value for invalid_client error', () => {
      const error = new TokenError(TokenErrorCode.InvalidClient, 'Client not found');
      expect(error.wwwAuthenticate).toBe('Basic realm="Client Authentication"');
    });

    it('should return undefined WWW-Authenticate for invalid_grant', () => {
      const error = new TokenError(TokenErrorCode.InvalidGrant, 'Bad grant');
      expect(error.wwwAuthenticate).toBeUndefined();
    });

    it('should return undefined WWW-Authenticate for invalid_request', () => {
      const error = new TokenError(TokenErrorCode.InvalidRequest, 'Bad request');
      expect(error.wwwAuthenticate).toBeUndefined();
    });

    it('should return undefined WWW-Authenticate for unsupported_grant_type', () => {
      const error = new TokenError(TokenErrorCode.UnsupportedGrantType, 'Unsupported');
      expect(error.wwwAuthenticate).toBeUndefined();
    });
  });
});
