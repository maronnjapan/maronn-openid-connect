import type { TokenClientInfo } from '@maronn-openid-connect/core';
import { describe, expect, it } from 'vitest';
import { providerDependencies } from '../../../../test-support/context.js';
import { CLIENT_ID, authorizationCodeRequest, refreshTokenRequest } from '../../../../test-support/token.js';
import { decideRefreshTokenIssuance } from './decide-refresh-token-issuance.js';

const refreshClient: TokenClientInfo = { clientId: CLIENT_ID, grantTypes: ['authorization_code', 'refresh_token'] };

describe('decideRefreshTokenIssuance', () => {
  describe('Client registration', () => {
    // RFC 7591 §2 / RFC 9700 §4.14: a client without the refresh_token grant could never use one.
    it('should issue no refresh token to a client not registered for the refresh_token grant', async () => {
      const { deps } = await providerDependencies();

      expect(
        decideRefreshTokenIssuance(
          deps,
          { clientId: CLIENT_ID, grantTypes: ['authorization_code'] },
          authorizationCodeRequest({ scope: ['openid', 'offline_access'] }),
        ),
      ).toEqual({ grantHasOfflineAccess: false, boundSessionId: 'session-1', issueRefreshToken: false });
    });
  });

  describe('authorization_code grant', () => {
    // OIDC Core 1.0 §11: an offline_access refresh token outlives the login session.
    it('should issue an offline refresh token bound to no session when offline_access was granted', async () => {
      const { deps } = await providerDependencies();

      expect(
        decideRefreshTokenIssuance(deps, refreshClient, authorizationCodeRequest({ scope: ['openid', 'offline_access'] })),
      ).toEqual({ grantHasOfflineAccess: true, boundSessionId: undefined, issueRefreshToken: true });
    });

    // OIDC Core 1.0 §11: "The Authorization Server MAY grant Refresh Tokens in other contexts".
    it('should issue an online refresh token bound to the login session of the code without offline_access', async () => {
      const { deps } = await providerDependencies();

      expect(decideRefreshTokenIssuance(deps, refreshClient, authorizationCodeRequest())).toEqual({
        grantHasOfflineAccess: false,
        boundSessionId: 'session-1',
        issueRefreshToken: true,
      });
    });

    it('should issue no online refresh token when the code has no login session to bind it to', async () => {
      const { deps } = await providerDependencies();

      expect(decideRefreshTokenIssuance(deps, refreshClient, authorizationCodeRequest({ sessionId: undefined }))).toEqual({
        grantHasOfflineAccess: false,
        boundSessionId: undefined,
        issueRefreshToken: false,
      });
    });

    it('should issue no online refresh token when onlineRefreshTokenEnabled is false', async () => {
      const { deps } = await providerDependencies({ options: { config: { onlineRefreshTokenEnabled: false } } });

      expect(decideRefreshTokenIssuance(deps, refreshClient, authorizationCodeRequest())).toEqual({
        grantHasOfflineAccess: false,
        boundSessionId: 'session-1',
        issueRefreshToken: false,
      });
    });

    // The setting turns off the replacement of a refresh token only; the first issuance stays.
    it('should still issue a refresh token for the code when refreshTokenRotationEnabled is false', async () => {
      const { deps } = await providerDependencies({ options: { config: { refreshTokenRotationEnabled: false } } });

      expect(
        decideRefreshTokenIssuance(deps, refreshClient, authorizationCodeRequest({ scope: ['openid', 'offline_access'] })),
      ).toEqual({ grantHasOfflineAccess: true, boundSessionId: undefined, issueRefreshToken: true });
    });
  });

  describe('refresh_token grant', () => {
    // RFC 6749 §6: narrowing the scope of one refresh does not take offline_access from the grant.
    it('should keep rotating an offline refresh token whose narrowed scope left out offline_access', async () => {
      const { deps } = await providerDependencies();

      expect(
        decideRefreshTokenIssuance(deps, refreshClient, refreshTokenRequest({ scope: ['openid'], hadOfflineAccess: true })),
      ).toEqual({ grantHasOfflineAccess: true, boundSessionId: undefined, issueRefreshToken: true });
    });

    it('should keep the session binding of a rotated online refresh token', async () => {
      const { deps } = await providerDependencies();

      expect(
        decideRefreshTokenIssuance(
          deps,
          refreshClient,
          refreshTokenRequest({ scope: ['openid'], hadOfflineAccess: false, sessionId: 'session-1' }),
        ),
      ).toEqual({ grantHasOfflineAccess: false, boundSessionId: 'session-1', issueRefreshToken: true });
    });

    // RFC 6749 §6: without a new refresh token the client keeps the one it presented.
    it('should issue no new offline refresh token when refreshTokenRotationEnabled is false', async () => {
      const { deps } = await providerDependencies({ options: { config: { refreshTokenRotationEnabled: false } } });

      expect(decideRefreshTokenIssuance(deps, refreshClient, refreshTokenRequest())).toEqual({
        grantHasOfflineAccess: true,
        boundSessionId: undefined,
        issueRefreshToken: false,
      });
    });

    it('should issue no new online refresh token when refreshTokenRotationEnabled is false', async () => {
      const { deps } = await providerDependencies({ options: { config: { refreshTokenRotationEnabled: false } } });

      expect(
        decideRefreshTokenIssuance(
          deps,
          refreshClient,
          refreshTokenRequest({ scope: ['openid'], hadOfflineAccess: false, sessionId: 'session-1' }),
        ),
      ).toEqual({ grantHasOfflineAccess: false, boundSessionId: 'session-1', issueRefreshToken: false });
    });
  });
});
