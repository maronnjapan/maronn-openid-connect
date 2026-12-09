import { describe, expect, it } from 'vitest';
import { RevocationEndpointError } from '../response.js';
import { parseRevocationRequest } from './parse-request.js';

describe('parseRevocationRequest', () => {
  it('should return the form parameters and the Authorization header', () => {
    const parsed = parseRevocationRequest({
      contentType: 'application/x-www-form-urlencoded',
      authorization: 'Basic abc',
      body: 'token=token-1&token_type_hint=refresh_token',
    });

    expect(parsed).toEqual({
      params: { token: 'token-1', token_type_hint: 'refresh_token' },
      authorization: 'Basic abc',
    });
  });

  it('should return an empty authorization when the request has no Authorization header', () => {
    const parsed = parseRevocationRequest({
      contentType: 'application/x-www-form-urlencoded',
      authorization: null,
      body: 'token=token-1&client_id=public-client',
    });

    expect(parsed).toEqual({
      params: { token: 'token-1', client_id: 'public-client' },
      authorization: '',
    });
  });

  // RFC 7009 §2.1: the request body is application/x-www-form-urlencoded.
  it('should reject a JSON body with a 400 invalid_request', () => {
    const parsing = () =>
      parseRevocationRequest({
        contentType: 'application/json',
        authorization: null,
        body: JSON.stringify({ token: 'token-1' }),
      });

    expect(parsing).toThrow(RevocationEndpointError);
    expect(parsing).toThrow(
      expect.objectContaining({
        response: {
          status: 400,
          body: { error: 'invalid_request', error_description: 'Content-Type must be application/x-www-form-urlencoded' },
        },
      }),
    );
  });

  // RFC 7009 §2.1: a request without a Content-Type header is not a form either.
  it('should reject a request without a Content-Type header with a 400 invalid_request', () => {
    const parsing = () => parseRevocationRequest({ contentType: null, authorization: null, body: 'token=token-1' });

    expect(parsing).toThrow(RevocationEndpointError);
    expect(parsing).toThrow(
      expect.objectContaining({
        response: {
          status: 400,
          body: { error: 'invalid_request', error_description: 'Content-Type must be application/x-www-form-urlencoded' },
        },
      }),
    );
  });

  // A body that could not be read is not a malformed request: the plain Error is answered with 500 server_error.
  it('should throw a plain Error when the body could not be read', () => {
    const parsing = () =>
      parseRevocationRequest({
        contentType: 'application/x-www-form-urlencoded',
        authorization: null,
        body: null,
      });

    expect(parsing).toThrow('The body of the revocation request could not be read');
    expect(parsing).not.toThrow(RevocationEndpointError);
  });
});
