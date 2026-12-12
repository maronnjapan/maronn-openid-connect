import { describe, expect, it } from 'vitest';
import { TokenEndpointError } from '../../endpoints/token/response.js';
import { UserInfoEndpointError } from '../../endpoints/userinfo/response.js';
import { tokenEndpointErrorOf, userInfoEndpointErrorOf } from './error-responses.js';
import { MtlsError } from './errors.js';

describe('tokenEndpointErrorOf', () => {
  // RFC 6749 §5.2: 400 with error and error_description.
  it.each(['invalid_request', 'invalid_grant'] as const)('should turn an %s failure into the 400 error of the token endpoint', (code) => {
    const error = tokenEndpointErrorOf(new MtlsError(code, 'no certificate'));

    expect(error).toBeInstanceOf(TokenEndpointError);
    expect((error as TokenEndpointError).response).toEqual({
      status: 400,
      body: { error: code, error_description: 'no certificate' },
    });
  });

  it('should leave an invalid_token failure, which only a protected resource answers, as it is', () => {
    const failure = new MtlsError('invalid_token', 'another certificate');

    expect(tokenEndpointErrorOf(failure)).toBe(failure);
  });

  it('should leave any other error as it is', () => {
    const failure = new Error('boom');

    expect(tokenEndpointErrorOf(failure)).toBe(failure);
  });
});

describe('userInfoEndpointErrorOf', () => {
  // RFC 8705 §3: HTTP 401 and the invalid_token error code, per RFC 6750.
  it('should turn an invalid_token failure into the 401 error of the UserInfo endpoint, with the error in the challenge', () => {
    const error = userInfoEndpointErrorOf(new MtlsError('invalid_token', 'another certificate'));

    expect(error).toBeInstanceOf(UserInfoEndpointError);
    expect((error as UserInfoEndpointError).response).toEqual({
      status: 401,
      body: { error: 'invalid_token', error_description: 'another certificate' },
    });
    expect((error as UserInfoEndpointError).challenge).toEqual({ error: 'invalid_token', errorDescription: 'another certificate' });
  });

  it.each(['invalid_request', 'invalid_grant'] as const)('should leave an %s failure, which only the token endpoint answers, as it is', (code) => {
    const failure = new MtlsError(code, 'no certificate');

    expect(userInfoEndpointErrorOf(failure)).toBe(failure);
  });

  it('should leave any other error as it is', () => {
    const failure = new Error('boom');

    expect(userInfoEndpointErrorOf(failure)).toBe(failure);
  });
});
