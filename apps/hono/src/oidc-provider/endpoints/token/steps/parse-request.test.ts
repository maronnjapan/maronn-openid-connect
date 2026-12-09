import { describe, expect, it } from 'vitest';
import { TokenEndpointError } from '../response.js';
import { parseTokenRequest, type TokenRequestInput } from './parse-request.js';

const FORM = 'application/x-www-form-urlencoded';

/** The values of a form POST of the fields, with the Authorization header when one is given. */
function formRequest(fields: Record<string, string>, authorization: string | null = null): TokenRequestInput {
  return { contentType: FORM, authorization, body: new URLSearchParams(fields).toString() };
}

/** The values of a POST of the body with the Content-Type, without an Authorization header. */
function rawRequest(body: string, contentType: string | null): TokenRequestInput {
  return { contentType, authorization: null, body };
}

describe('parseTokenRequest', () => {
  describe('Form body', () => {
    // RFC 6749 §4.1.3 / §2.3.1: the form fields and the Authorization header.
    it('should return every form field as params and the Authorization header as it was sent', () => {
      const input = formRequest(
        { grant_type: 'authorization_code', code: 'code-1', redirect_uri: 'https://rp.example.com/callback' },
        'Basic Y2xpZW50LTE6c2VjcmV0',
      );

      expect(parseTokenRequest(input)).toEqual({
        params: {
          grant_type: 'authorization_code',
          code: 'code-1',
          redirect_uri: 'https://rp.example.com/callback',
        },
        authorization: 'Basic Y2xpZW50LTE6c2VjcmV0',
      });
    });

    it('should return an empty authorization when the request has no Authorization header', () => {
      const input = formRequest({ grant_type: 'refresh_token', refresh_token: 'rt-1' });

      expect(parseTokenRequest(input)).toEqual({
        params: { grant_type: 'refresh_token', refresh_token: 'rt-1' },
        authorization: '',
      });
    });

    // RFC 9110 §8.3.1: media types are case-insensitive and may carry parameters.
    it('should accept a form Content-Type written in another case with a charset parameter', () => {
      const input = rawRequest('grant_type=authorization_code', 'Application/X-WWW-Form-URLEncoded; charset=UTF-8');

      expect(parseTokenRequest(input)).toEqual({
        params: { grant_type: 'authorization_code' },
        authorization: '',
      });
    });
  });

  describe('Malformed requests', () => {
    // RFC 6749 §4.1.3 / OIDC Core 1.0 §3.1.3.1: the body MUST be application/x-www-form-urlencoded.
    it('should reject a JSON body with 400 invalid_request', () => {
      const parsing = () => parseTokenRequest(rawRequest('{"grant_type":"authorization_code"}', 'application/json'));

      expect(parsing).toThrow(TokenEndpointError);
      expect(parsing).toThrow(
        expect.objectContaining({
          response: {
            status: 400,
            body: {
              error: 'invalid_request',
              error_description: 'Token requests must use application/x-www-form-urlencoded',
            },
          },
        }),
      );
    });

    // RFC 6749 §4.1.3: a request without a Content-Type header is not a form either.
    it('should reject a request without a Content-Type header with 400 invalid_request', () => {
      const parsing = () => parseTokenRequest(rawRequest('grant_type=authorization_code', null));

      expect(parsing).toThrow(
        expect.objectContaining({
          response: {
            status: 400,
            body: {
              error: 'invalid_request',
              error_description: 'Token requests must use application/x-www-form-urlencoded',
            },
          },
        }),
      );
    });

    // RFC 6749 §3.2: request parameters MUST NOT be included more than once.
    it('should reject a repeated parameter with 400 invalid_request naming the parameter', () => {
      const parsing = () => parseTokenRequest(rawRequest('grant_type=authorization_code&code=a&code=b', FORM));

      expect(parsing).toThrow(
        expect.objectContaining({
          response: {
            status: 400,
            body: { error: 'invalid_request', error_description: 'Parameter "code" must not be repeated' },
          },
        }),
      );
    });

    // RFC 6749 §4.1.3: grant_type is REQUIRED.
    it('should reject a form without grant_type with 400 invalid_request', () => {
      const parsing = () => parseTokenRequest(formRequest({ code: 'code-1' }));

      expect(parsing).toThrow(
        expect.objectContaining({
          response: {
            status: 400,
            body: { error: 'invalid_request', error_description: 'Missing required parameter: grant_type' },
          },
        }),
      );
    });

    // A form body that could not be read is not a failure of the client: it is not a TokenEndpointError,
    // so the endpoint answers it with 500 server_error.
    it('should throw an Error that is not a TokenEndpointError for a form body that could not be read', () => {
      const parsing = () => parseTokenRequest({ contentType: FORM, authorization: null, body: null });

      expect(parsing).toThrow('The body of the token request could not be read');
      expect(parsing).not.toThrow(TokenEndpointError);
    });
  });
});
