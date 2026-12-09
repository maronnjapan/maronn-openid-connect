import { describe, expect, it } from 'vitest';
import { BEARER_CHALLENGE, UserInfoEndpointError, userInfoChallengeHeader, type UserInfoChallenges } from '../response.js';
import { parseUserInfoRequest, type UserInfoRequestInput } from './parse-access-token.js';

/** The values of a GET of the UserInfo endpoint, with the Authorization header when one is given. */
function getRequest(authorization: string | null = null): UserInfoRequestInput {
  return { method: 'GET', authorization, contentType: null, body: '' };
}

/** The values of a form POST of the fields, with the Authorization header when one is given. */
function formRequest(fields: Record<string, string>, authorization: string | null = null): UserInfoRequestInput {
  return {
    method: 'POST',
    authorization,
    contentType: 'application/x-www-form-urlencoded',
    body: new URLSearchParams(fields).toString(),
  };
}

/** The error the call throws, or undefined. */
function errorOf(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('parseUserInfoRequest', () => {
  describe('Authorization header', () => {
    // RFC 6750 §2.1
    it('should read the token of the Bearer scheme', () => {
      expect(parseUserInfoRequest(getRequest('Bearer token-1'))).toBe('token-1');
    });

    // RFC 7235 §2.1: the authentication scheme is case-insensitive; the token is kept verbatim.
    it('should match the scheme case-insensitively and keep the token as it is', () => {
      expect(parseUserInfoRequest(getRequest('bEaReR Token-ABC'))).toBe('Token-ABC');
    });

    // RFC 6750 §2.1: credentials = "Bearer" 1*SP b64token — one or more spaces follow the scheme.
    it('should read the token after several spaces following the scheme', () => {
      expect(parseUserInfoRequest(getRequest('Bearer   token-1'))).toBe('token-1');
    });
  });

  describe('Form body', () => {
    // RFC 6750 §2.2
    it('should read access_token from a form POST whose media type differs in case and has parameters', () => {
      const input: UserInfoRequestInput = {
        ...formRequest({ access_token: 'token-1' }),
        contentType: 'Application/X-WWW-Form-Urlencoded; charset=UTF-8',
      };

      expect(parseUserInfoRequest(input)).toBe('token-1');
    });

    it('should ignore access_token in a body that is not a form', () => {
      const input: UserInfoRequestInput = {
        method: 'POST',
        authorization: null,
        contentType: 'application/json',
        body: JSON.stringify({ access_token: 'token-1' }),
      };

      expect(errorOf(() => parseUserInfoRequest(input))).toMatchObject({ response: { status: 401 } });
    });
  });

  describe('Errors', () => {
    // RFC 6750 §2: a client MUST NOT use more than one method in a request.
    // RFC 9449 §7.2: both methods are Bearer ones, so the mechanism is known and its challenge alone delivers the error.
    it('should reject a token sent both in the header and in the body with 400 invalid_request in the Bearer challenge', () => {
      const input = formRequest({ access_token: 'token-2' }, 'Bearer token-1');

      const error = errorOf(() => parseUserInfoRequest(input));

      expect(error).toMatchObject({
        response: {
          status: 400,
          body: { error: 'invalid_request', error_description: 'Multiple access token methods are not allowed' },
        },
      });
      expect(error).toHaveProperty('challenge', { error: 'invalid_request' });
    });

    // RFC 9449 §7.2 Figure 18: the challenge of another accepted scheme stays bare.
    it('should leave the error of two Bearer methods out of the challenge of another scheme', () => {
      const input = formRequest({ access_token: 'token-2' }, 'Bearer token-1');
      const challenges: UserInfoChallenges = {
        offered: [BEARER_CHALLENGE, { scheme: 'DPoP', parameters: ['algs="ES256"'] }],
        scheme: 'Bearer',
      };

      const error = errorOf(() => parseUserInfoRequest(input));
      const challenge = error instanceof UserInfoEndpointError ? error.challenge : undefined;

      expect(challenge).toBeDefined();
      expect(userInfoChallengeHeader(challenges, challenge ?? 'without-error')).toBe(
        'Bearer realm="UserInfo", error="invalid_request", DPoP algs="ES256"',
      );
    });

    // RFC 6750 §3.1: a request without authentication gets challenges without an error.
    it('should reject a request without a token with 401 and challenges without an error', () => {
      const error = errorOf(() => parseUserInfoRequest(getRequest()));

      expect(error).toBeInstanceOf(UserInfoEndpointError);
      expect(error).toMatchObject({
        response: {
          status: 401,
          body: { error: 'invalid_token', error_description: 'Access token is required' },
        },
        challenge: 'without-error',
      });
    });

    it('should reject a form body that could not be read with 400 invalid_request and no challenge', () => {
      const input: UserInfoRequestInput = { ...formRequest({}), body: null };

      const error = errorOf(() => parseUserInfoRequest(input));

      expect(error).toMatchObject({ response: { status: 400, body: { error: 'invalid_request' } } });
      expect(error).toHaveProperty('challenge', undefined);
    });

    it('should treat another authentication scheme as no token', () => {
      const error = errorOf(() => parseUserInfoRequest(getRequest('Basic dXNlcjpwYXNz')));

      expect(error).toMatchObject({ response: { status: 401 } });
    });
  });
});
