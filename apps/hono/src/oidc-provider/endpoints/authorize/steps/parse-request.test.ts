import { AuthorizationError } from '@maronn-openid-connect/core';
import { describe, expect, it } from 'vitest';
import { TEST_ISSUER } from '../../../../test-support/context.js';
import { parseAuthorizationRequest, type AuthorizationHttpRequestInput } from './parse-request.js';

const AUTHORIZE_URL = TEST_ISSUER + '/authorize';
const FORM = 'application/x-www-form-urlencoded';

describe('parseAuthorizationRequest', () => {
  describe('Transport', () => {
    it('should return the query parameters of a GET request', () => {
      const input: AuthorizationHttpRequestInput = {
        method: 'GET',
        url: AUTHORIZE_URL + '?client_id=client-1&response_type=code&scope=openid',
        contentType: null,
        body: null,
      };

      expect(parseAuthorizationRequest(input)).toEqual({
        params: { client_id: 'client-1', response_type: 'code', scope: 'openid' },
      });
    });

    // OIDC Core 1.0 §3.1.2.1 / §13.2: POST sends the parameters form-encoded.
    it('should return the form fields of a POST request with a charset in its Content-Type', () => {
      const input: AuthorizationHttpRequestInput = {
        method: 'POST',
        url: AUTHORIZE_URL,
        contentType: 'application/x-www-form-urlencoded; charset=UTF-8',
        body: 'client_id=client-1&scope=openid',
      };

      expect(parseAuthorizationRequest(input)).toEqual({ params: { client_id: 'client-1', scope: 'openid' } });
    });

    // OIDC Core 1.0 §13.2
    it('should return bad_request for a POST that is not application/x-www-form-urlencoded', () => {
      const input: AuthorizationHttpRequestInput = {
        method: 'POST',
        url: AUTHORIZE_URL,
        contentType: 'application/json',
        body: JSON.stringify({ client_id: 'client-1' }),
      };

      expect(parseAuthorizationRequest(input)).toEqual({
        kind: 'bad_request',
        error: 'invalid_request',
        errorDescription: 'Authorization POST requests must use application/x-www-form-urlencoded',
      });
    });

    // OIDC Core 1.0 §13.2: the Content-Type is checked before the body, so a
    // body the OP could not read does not change the answer.
    it.each([
      ['a JSON Content-Type', 'application/json'],
      ['no Content-Type', null],
    ])('should return bad_request for a POST with %s even when its body could not be read', (_label, contentType) => {
      const input: AuthorizationHttpRequestInput = { method: 'POST', url: AUTHORIZE_URL, contentType, body: null };

      expect(parseAuthorizationRequest(input)).toEqual({
        kind: 'bad_request',
        error: 'invalid_request',
        errorDescription: 'Authorization POST requests must use application/x-www-form-urlencoded',
      });
    });

    // OIDC Core 1.0 §13.2: a POST is a form. A media type that only starts with
    // the name of the form type is another media type, and so is the list of two
    // Content-Type headers.
    it.each([
      'application/x-www-form-urlencodedx',
      'application/x-www-form-urlencoded+json',
      'application/x-www-form-urlencoded charset=UTF-8',
      'application/x-www-form-urlencoded, application/json',
    ])('should return bad_request for a POST whose media type only starts with the form type: %s', (contentType) => {
      const input: AuthorizationHttpRequestInput = { method: 'POST', url: AUTHORIZE_URL, contentType, body: 'client_id=client-1' };

      expect(parseAuthorizationRequest(input)).toEqual({
        kind: 'bad_request',
        error: 'invalid_request',
        errorDescription: 'Authorization POST requests must use application/x-www-form-urlencoded',
      });
    });

    // RFC 9110 §8.3.1: the media type is compared without regard to letter case,
    // and the whitespace around it and its parameters are not part of it.
    it.each([
      'Application/X-WWW-Form-Urlencoded',
      ' application/x-www-form-urlencoded ; charset=UTF-8',
    ])('should return the form fields of a POST whose media type is the form type in another letter case or with whitespace: %s', (contentType) => {
      const input: AuthorizationHttpRequestInput = { method: 'POST', url: AUTHORIZE_URL, contentType, body: 'client_id=client-1&scope=openid' };

      expect(parseAuthorizationRequest(input)).toEqual({ params: { client_id: 'client-1', scope: 'openid' } });
    });

    // RFC 6749 §4.1.2.1: a form body the OP could not read is an unexpected
    // condition of the OP, not a fault of the request. The step throws an Error
    // that is not an AuthorizationError, which the pipeline answers with
    // server_error (authorizationErrorOutcome()).
    it('should throw an Error that is not an AuthorizationError for a form POST whose body could not be read', () => {
      const parsing = () => parseAuthorizationRequest({ method: 'POST', url: AUTHORIZE_URL, contentType: FORM, body: null });

      expect(parsing).toThrow(new Error('The body of the authorization request could not be read'));
      expect(parsing).not.toThrow(AuthorizationError);
    });

    // OIDC Core 1.0 §3.1.2.1: a GET carries the parameters in the query; only a
    // POST carries them in the body.
    it('should take the parameters of a GET request from the query of its url and ignore its body', () => {
      const input: AuthorizationHttpRequestInput = {
        method: 'GET',
        url: AUTHORIZE_URL + '?client_id=client-1&scope=openid',
        contentType: FORM,
        body: 'client_id=client-2&scope=profile',
      };

      expect(parseAuthorizationRequest(input)).toEqual({ params: { client_id: 'client-1', scope: 'openid' } });
    });
  });

  describe('Parameters', () => {
    // OIDC Core 1.0 §3.1.2.1 / RFC 6749 §3.1: request parameters MUST NOT be repeated.
    it('should return bad_request naming the parameter a GET request repeats', () => {
      const input: AuthorizationHttpRequestInput = {
        method: 'GET',
        url: AUTHORIZE_URL + '?client_id=client-1&response_type=code&response_type=token',
        contentType: null,
        body: null,
      };

      expect(parseAuthorizationRequest(input)).toEqual({
        kind: 'bad_request',
        error: 'invalid_request',
        errorDescription: 'Parameter "response_type" must not be repeated',
      });
    });

    // RFC 6749 §3.1: the raw body is scanned, so a repeated form field is caught too.
    it('should return bad_request naming the field a POST body repeats', () => {
      const input: AuthorizationHttpRequestInput = {
        method: 'POST',
        url: AUTHORIZE_URL,
        contentType: FORM,
        body: 'client_id=client-1&scope=openid&scope=profile',
      };

      expect(parseAuthorizationRequest(input)).toEqual({
        kind: 'bad_request',
        error: 'invalid_request',
        errorDescription: 'Parameter "scope" must not be repeated',
      });
    });

    it('should return bad_request when client_id is missing', () => {
      const input: AuthorizationHttpRequestInput = {
        method: 'GET',
        url: AUTHORIZE_URL + '?response_type=code&scope=openid',
        contentType: null,
        body: null,
      };

      expect(parseAuthorizationRequest(input)).toEqual({
        kind: 'bad_request',
        error: 'invalid_request',
        errorDescription: 'Missing required parameter: client_id',
      });
    });
  });
});
