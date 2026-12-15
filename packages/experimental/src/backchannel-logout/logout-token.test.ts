import { describe, expect, it } from 'vitest';
import {
  BACKCHANNEL_LOGOUT_EVENT,
  buildLogoutRequestBody,
  buildLogoutTokenClaims,
  isSuccessfulLogoutResponse,
} from './logout-token.js';

describe('buildLogoutTokenClaims', () => {
  // Back-Channel Logout 1.0 §2.4: iss, aud, iat, exp, jti and events are
  // REQUIRED, and the events member holds the back-channel logout event.
  describe('Required claims', () => {
    it('should return every required claim with the event and both sub and sid', () => {
      expect(
        buildLogoutTokenClaims({
          issuer: 'https://op.example',
          clientId: 'client-1',
          subject: 'user-1',
          sessionId: 'sid-1',
          issuedAt: 1_700_000_000,
          expiresIn: 120,
          jti: 'jti-1',
        }),
      ).toEqual({
        iss: 'https://op.example',
        aud: 'client-1',
        iat: 1_700_000_000,
        exp: 1_700_000_120,
        jti: 'jti-1',
        events: { [BACKCHANNEL_LOGOUT_EVENT]: {} },
        sub: 'user-1',
        sid: 'sid-1',
      });
    });

    // §2.4: a Logout Token MUST NOT contain a nonce claim.
    it('should never return a nonce claim', () => {
      const claims = buildLogoutTokenClaims({
        issuer: 'https://op.example',
        clientId: 'client-1',
        subject: 'user-1',
        issuedAt: 1,
        expiresIn: 1,
        jti: 'j',
      });

      expect('nonce' in claims).toBe(false);
    });
  });

  // §2.4: a Logout Token MUST contain either a sub or a sid claim.
  describe('Subject and session', () => {
    it('should leave out sid when only the subject is known', () => {
      const claims = buildLogoutTokenClaims({
        issuer: 'https://op.example',
        clientId: 'client-1',
        subject: 'user-1',
        issuedAt: 1,
        expiresIn: 1,
        jti: 'j',
      });

      expect(claims.sub).toBe('user-1');
      expect('sid' in claims).toBe(false);
    });

    it('should reject a token with neither sub nor sid', () => {
      expect(() =>
        buildLogoutTokenClaims({ issuer: 'https://op.example', clientId: 'client-1', issuedAt: 1, expiresIn: 1, jti: 'j' }),
      ).toThrow(TypeError);
    });
  });
});

describe('buildLogoutRequestBody', () => {
  // §2.5: the POST body is form-encoded and carries the token in logout_token.
  it('should put the token into the logout_token form parameter', () => {
    expect(buildLogoutRequestBody('a.b.c')).toBe('logout_token=a.b.c');
  });
});

describe('isSuccessfulLogoutResponse', () => {
  // §2.8: 200 OK, and 204 No Content from frameworks that substitute it.
  it('should take 200 and 204 as success and anything else as failure', () => {
    expect(isSuccessfulLogoutResponse(200)).toBe(true);
    expect(isSuccessfulLogoutResponse(204)).toBe(true);
    expect(isSuccessfulLogoutResponse(400)).toBe(false);
    expect(isSuccessfulLogoutResponse(302)).toBe(false);
  });
});
