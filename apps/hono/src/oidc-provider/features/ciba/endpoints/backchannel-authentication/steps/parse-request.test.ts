import { describe, expect, it } from 'vitest';
import { BackchannelAuthenticationEndpointError } from '../response.js';
import { parseBackchannelAuthenticationRequest, type BackchannelAuthenticationRequestInput } from './parse-request.js';

/** The values of a form POST to the backchannel authentication endpoint, with the given ones replaced. */
function formRequest(input: Partial<BackchannelAuthenticationRequestInput> = {}): BackchannelAuthenticationRequestInput {
  return { contentType: 'application/x-www-form-urlencoded', authorization: null, body: '', ...input };
}

/** What the step throws for the input. */
function failureOf(input: BackchannelAuthenticationRequestInput): unknown {
  try {
    parseBackchannelAuthenticationRequest(input);
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('parseBackchannelAuthenticationRequest', () => {
  // CIBA Core 1.0 §7.1: the request is an application/x-www-form-urlencoded POST.
  it('should return the form parameters and the Authorization header', () => {
    const input = formRequest({
      authorization: 'Basic Y2liYS1jbGllbnQ6c2VjcmV0',
      body: new URLSearchParams({ scope: 'openid', login_hint: 'alice' }).toString(),
    });

    expect(parseBackchannelAuthenticationRequest(input)).toEqual({
      params: { scope: 'openid', login_hint: 'alice' },
      authorization: 'Basic Y2liYS1jbGllbnQ6c2VjcmV0',
    });
  });

  it('should accept a form media type with a charset parameter and return an empty authorization without the header', () => {
    const input = formRequest({
      contentType: 'application/x-www-form-urlencoded;charset=UTF-8',
      authorization: null,
      body: 'client_id=ciba-client',
    });

    expect(parseBackchannelAuthenticationRequest(input)).toEqual({
      params: { client_id: 'ciba-client' },
      authorization: '',
    });
  });

  it('should reject a JSON body with invalid_request', () => {
    const error = failureOf(formRequest({
      contentType: 'application/json',
      body: JSON.stringify({ login_hint: 'alice' }),
    }));

    expect(error).toBeInstanceOf(BackchannelAuthenticationEndpointError);
    expect(error).toMatchObject({
      response: {
        status: 400,
        body: {
          error: 'invalid_request',
          error_description: 'Backchannel authentication requests must use application/x-www-form-urlencoded',
        },
      },
    });
  });

  // CIBA Core 1.0 §7.1: a request without a Content-Type does not say it is a form either.
  it('should reject a request without a Content-Type with invalid_request', () => {
    const error = failureOf(formRequest({ contentType: null, body: 'scope=openid&login_hint=alice' }));

    expect(error).toBeInstanceOf(BackchannelAuthenticationEndpointError);
    expect(error).toMatchObject({ response: { status: 400, body: { error: 'invalid_request' } } });
  });

  // RFC 6749 §3.1: request parameters MUST NOT be included more than once.
  it('should reject a repeated parameter with invalid_request naming the parameter', () => {
    const error = failureOf(formRequest({ body: 'scope=openid&login_hint=alice&login_hint=bob' }));

    expect(error).toMatchObject({
      response: {
        status: 400,
        body: { error: 'invalid_request', error_description: 'Parameter "login_hint" must not be repeated' },
      },
    });
  });

  // A body the handler could not read is not the client's mistake: a plain Error, which the endpoint answers with 500.
  it('should throw a plain Error when the body could not be read', () => {
    const error = failureOf(formRequest({ body: null }));

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(BackchannelAuthenticationEndpointError);
    expect((error as Error).message).toBe('The body of the backchannel authentication request could not be read');
  });
});
