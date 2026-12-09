import { describe, expect, it } from 'vitest';
import { ParEndpointError } from '../response.js';
import { parsePushedAuthorizationRequest } from './parse-request.js';

describe('parsePushedAuthorizationRequest', () => {
  it('should return the form parameters and the Authorization header', () => {
    const parsed = parsePushedAuthorizationRequest({
      contentType: 'application/x-www-form-urlencoded',
      authorization: 'Basic abc',
      body: 'client_id=client-1&scope=openid',
    });

    expect(parsed).toEqual({
      params: { client_id: 'client-1', scope: 'openid' },
      authorization: 'Basic abc',
    });
  });

  it('should return an empty authorization when the request has no Authorization header', () => {
    const parsed = parsePushedAuthorizationRequest({
      contentType: 'application/x-www-form-urlencoded',
      authorization: null,
      body: 'client_id=client-1',
    });

    expect(parsed).toEqual({
      params: { client_id: 'client-1' },
      authorization: '',
    });
  });

  it('should accept a form Content-Type that carries a charset parameter', () => {
    const parsed = parsePushedAuthorizationRequest({
      contentType: 'Application/X-WWW-Form-Urlencoded; charset=UTF-8',
      authorization: null,
      body: 'client_id=client-1',
    });

    expect(parsed).toEqual({
      params: { client_id: 'client-1' },
      authorization: '',
    });
  });

  // RFC 9126 §2.1: the body is application/x-www-form-urlencoded.
  it('should reject a JSON body with a 400 invalid_request', () => {
    const parsing = () =>
      parsePushedAuthorizationRequest({
        contentType: 'application/json',
        authorization: null,
        body: JSON.stringify({ client_id: 'client-1' }),
      });

    expect(parsing).toThrow(ParEndpointError);
    expect(parsing).toThrow(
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

  // RFC 9126 §2.1: a request without a Content-Type header is not a form either.
  it('should reject a request without a Content-Type header with a 400 invalid_request', () => {
    const parsing = () =>
      parsePushedAuthorizationRequest({ contentType: null, authorization: null, body: 'client_id=client-1' });

    expect(parsing).toThrow(ParEndpointError);
    expect(parsing).toThrow(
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

  // RFC 6749 §3.1: request parameters MUST NOT be included more than once.
  it('should reject a repeated parameter with a 400 invalid_request that names it', () => {
    const parsing = () =>
      parsePushedAuthorizationRequest({
        contentType: 'application/x-www-form-urlencoded',
        authorization: null,
        body: 'client_id=client-1&scope=openid&scope=profile',
      });

    expect(parsing).toThrow(
      expect.objectContaining({
        response: {
          status: 400,
          body: { error: 'invalid_request', error_description: 'Parameter "scope" must not be repeated' },
        },
      }),
    );
  });

  // A body that could not be read is not a malformed request: the plain Error is answered with 500 server_error.
  it('should throw a plain Error when the body could not be read', () => {
    const parsing = () =>
      parsePushedAuthorizationRequest({
        contentType: 'application/x-www-form-urlencoded',
        authorization: null,
        body: null,
      });

    expect(parsing).toThrow('The body of the pushed authorization request could not be read');
    expect(parsing).not.toThrow(ParEndpointError);
  });
});
