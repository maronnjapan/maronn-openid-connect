import { describe, expect, it } from 'vitest';
import { ParEndpointError } from '../response.js';
import { parsePushedAuthorizationRequest, type PushedAuthorizationRequestInput } from './parse-request.js';

/** What the mapper reads from a pushed form request. */
function formInput(overrides: Partial<PushedAuthorizationRequestInput> = {}): PushedAuthorizationRequestInput {
  return { contentType: 'application/x-www-form-urlencoded', authorization: null, body: 'client_id=client-1', ...overrides };
}

describe('parsePushedAuthorizationRequest', () => {
  it('should return the form parameters and the Authorization header', () => {
    expect(
      parsePushedAuthorizationRequest(formInput({ body: 'client_id=client-1&scope=openid', authorization: 'Basic abc' })),
    ).toEqual({
      params: { client_id: 'client-1', scope: 'openid' },
      authorization: 'Basic abc',
    });
  });

  it('should return an empty authorization when the request has no Authorization header', () => {
    expect(parsePushedAuthorizationRequest(formInput())).toEqual({
      params: { client_id: 'client-1' },
      authorization: '',
    });
  });

  it('should accept a form Content-Type that carries a charset parameter', () => {
    expect(
      parsePushedAuthorizationRequest(formInput({ contentType: 'Application/X-WWW-Form-Urlencoded; charset=UTF-8' })),
    ).toEqual({
      params: { client_id: 'client-1' },
      authorization: '',
    });
  });

  // RFC 9126 §2.1: the body is application/x-www-form-urlencoded.
  it('should reject a JSON body with a 400 invalid_request', () => {
    const parse = () =>
      parsePushedAuthorizationRequest(
        formInput({ contentType: 'application/json', body: JSON.stringify({ client_id: 'client-1' }) }),
      );

    expect(parse).toThrow(ParEndpointError);
    expect(parse).toThrow(
      expect.objectContaining({
        response: {
          status: 400,
          body: {
            error: 'invalid_request',
            error_description: 'Pushed authorization requests must use application/x-www-form-urlencoded',
          },
        },
      }),
    );
  });

  it('should reject a request without a Content-Type with a 400 invalid_request', () => {
    expect(() => parsePushedAuthorizationRequest(formInput({ contentType: null }))).toThrow(ParEndpointError);
  });

  // RFC 6749 §3.1: request parameters MUST NOT be included more than once.
  it('should reject a repeated parameter with a 400 invalid_request that names it', () => {
    expect(() =>
      parsePushedAuthorizationRequest(formInput({ body: 'client_id=client-1&scope=openid&scope=profile' })),
    ).toThrow(
      expect.objectContaining({
        response: {
          status: 400,
          body: { error: 'invalid_request', error_description: 'Parameter "scope" must not be repeated' },
        },
      }),
    );
  });

  // A body the OP cannot read is its own failure, answered with 500 server_error by respondParError().
  it('should throw an error that is not a ParEndpointError when the body could not be read', () => {
    const parse = () => parsePushedAuthorizationRequest(formInput({ body: null }));

    expect(parse).toThrow('The body of the pushed authorization request could not be read');
    expect(parse).not.toThrow(ParEndpointError);
  });

  it('should check the Content-Type before the body', () => {
    expect(() => parsePushedAuthorizationRequest(formInput({ contentType: 'text/plain', body: null }))).toThrow(
      ParEndpointError,
    );
  });
});
