import { describe, expect, it } from 'vitest';
import { BackchannelAuthenticationEndpointError } from '../response.js';
import { parseBackchannelAuthenticationRequest, type BackchannelAuthenticationRequestInput } from './parse-request.js';

/** What the mapper reads from a backchannel authentication request sent as a form. */
function formInput(overrides: Partial<BackchannelAuthenticationRequestInput> = {}): BackchannelAuthenticationRequestInput {
  return { contentType: 'application/x-www-form-urlencoded', authorization: null, body: 'scope=openid&login_hint=alice', ...overrides };
}

describe('parseBackchannelAuthenticationRequest', () => {
  // CIBA Core 1.0 §7.1: the request is an application/x-www-form-urlencoded POST.
  it('should return the form parameters and the Authorization header', () => {
    const input = formInput({ authorization: 'Basic Y2liYS1jbGllbnQ6c2VjcmV0' });

    expect(parseBackchannelAuthenticationRequest(input)).toEqual({
      params: { scope: 'openid', login_hint: 'alice' },
      authorization: 'Basic Y2liYS1jbGllbnQ6c2VjcmV0',
    });
  });

  it('should accept a form media type with a charset parameter and return an empty authorization without the header', () => {
    const input = formInput({ contentType: 'application/x-www-form-urlencoded;charset=UTF-8', body: 'client_id=ciba-client' });

    expect(parseBackchannelAuthenticationRequest(input)).toEqual({
      params: { client_id: 'ciba-client' },
      authorization: '',
    });
  });

  it('should reject a JSON body with invalid_request', () => {
    const parse = () =>
      parseBackchannelAuthenticationRequest(formInput({ contentType: 'application/json', body: JSON.stringify({ login_hint: 'alice' }) }));

    expect(parse).toThrow(BackchannelAuthenticationEndpointError);
    expect(parse).toThrow(
      expect.objectContaining({
        response: {
          status: 400,
          body: {
            error: 'invalid_request',
            error_description: 'Backchannel authentication requests must use application/x-www-form-urlencoded',
          },
        },
      }),
    );
  });

  it('should reject a request without a Content-Type with invalid_request', () => {
    expect(() => parseBackchannelAuthenticationRequest(formInput({ contentType: null }))).toThrow(BackchannelAuthenticationEndpointError);
  });

  // RFC 6749 §3.1: request parameters MUST NOT be included more than once.
  it('should reject a repeated parameter with invalid_request naming the parameter', () => {
    expect(() => parseBackchannelAuthenticationRequest(formInput({ body: 'scope=openid&login_hint=alice&login_hint=bob' }))).toThrow(
      expect.objectContaining({
        response: {
          status: 400,
          body: { error: 'invalid_request', error_description: 'Parameter "login_hint" must not be repeated' },
        },
      }),
    );
  });

  // A body the OP cannot read is its own failure, answered with 500 server_error by respondBackchannelAuthenticationError().
  it('should throw an error that is not a BackchannelAuthenticationEndpointError when the body could not be read', () => {
    const parse = () => parseBackchannelAuthenticationRequest(formInput({ body: null }));

    expect(parse).toThrow('The body of the backchannel authentication request could not be read');
    expect(parse).not.toThrow(BackchannelAuthenticationEndpointError);
  });

  // The Content-Type is checked before the body, as it was before the mapper read the body.
  it('should reject a body that is not a form with invalid_request even when the body could not be read', () => {
    expect(() => parseBackchannelAuthenticationRequest(formInput({ contentType: 'application/json', body: null }))).toThrow(
      BackchannelAuthenticationEndpointError,
    );
  });
});
