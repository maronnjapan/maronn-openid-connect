import { describe, expect, it } from 'vitest';
import { TokenEndpointError } from '../response.js';
import { parseTokenRequest, type TokenRequestInput } from './parse-request.js';

const FORM = 'application/x-www-form-urlencoded';

/** What the mapper reads from a form POST with the fields. */
function formInput(fields: Record<string, string>, authorization: string | null = null): TokenRequestInput {
  return { contentType: FORM, authorization, body: new URLSearchParams(fields).toString() };
}

describe('parseTokenRequest', () => {
  describe('Form body', () => {
    // RFC 6749 §4.1.3 / §2.3.1: the form fields and the Authorization header.
    it('should return every form field as params and the Authorization header as it was sent', () => {
      const input = formInput(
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
      expect(parseTokenRequest(formInput({ grant_type: 'refresh_token', refresh_token: 'rt-1' }))).toEqual({
        params: { grant_type: 'refresh_token', refresh_token: 'rt-1' },
        authorization: '',
      });
    });

    // RFC 9110 §8.3.1: media types are case-insensitive and may carry parameters.
    it('should accept a form Content-Type written in another case with a charset parameter', () => {
      const input: TokenRequestInput = {
        contentType: 'Application/X-WWW-Form-URLEncoded; charset=UTF-8',
        authorization: null,
        body: 'grant_type=authorization_code',
      };

      expect(parseTokenRequest(input)).toEqual({ params: { grant_type: 'authorization_code' }, authorization: '' });
    });
  });

  describe('Malformed requests', () => {
    // RFC 6749 §4.1.3 / OIDC Core 1.0 §3.1.3.1: the body MUST be application/x-www-form-urlencoded.
    it('should reject a JSON body with 400 invalid_request', () => {
      const input: TokenRequestInput = {
        contentType: 'application/json',
        authorization: null,
        body: '{"grant_type":"authorization_code"}',
      };

      const parsing = () => parseTokenRequest(input);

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

    // RFC 6749 §4.1.3: the Content-Type is checked before the body, even one that could not be read.
    it('should reject a request without a Content-Type with 400 invalid_request, whatever its body', () => {
      const parsing = () => parseTokenRequest({ contentType: null, authorization: null, body: null });

      expect(parsing).toThrow(
        expect.objectContaining({ response: expect.objectContaining({ status: 400 }) }),
      );
    });

    // RFC 6749 §3.2: request parameters MUST NOT be included more than once.
    it('should reject a repeated parameter with 400 invalid_request naming the parameter', () => {
      const input: TokenRequestInput = { contentType: FORM, authorization: null, body: 'grant_type=authorization_code&code=a&code=b' };

      expect(() => parseTokenRequest(input)).toThrow(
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
      expect(() => parseTokenRequest(formInput({ code: 'code-1' }))).toThrow(
        expect.objectContaining({
          response: {
            status: 400,
            body: { error: 'invalid_request', error_description: 'Missing required parameter: grant_type' },
          },
        }),
      );
    });

    // RFC 6749 §5.2: a body the OP could not read is its own failure, answered with server_error.
    it('should throw an Error that is not a TokenEndpointError for a form body that could not be read', () => {
      const parsing = () => parseTokenRequest({ contentType: FORM, authorization: null, body: null });

      expect(parsing).toThrow(Error);
      expect(parsing).not.toThrow(TokenEndpointError);
    });
  });
});
