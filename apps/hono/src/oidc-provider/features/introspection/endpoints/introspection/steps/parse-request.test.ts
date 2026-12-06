import { describe, expect, it } from 'vitest';
import { formPost, requestTo } from '../../../../../../test-support/context.js';
import { introspectionRequestOf } from '../request.js';
import { IntrospectionEndpointError } from '../response.js';
import { parseIntrospectionRequest } from './parse-request.js';

const FORM = 'application/x-www-form-urlencoded';

describe('parseIntrospectionRequest', () => {
  it('should return the form parameters and the Authorization header', async () => {
    const input = await introspectionRequestOf(
      formPost('/introspect', { token: 'token-1', token_type_hint: 'access_token' }, { Authorization: 'Basic abc' }),
    );

    expect(parseIntrospectionRequest(input)).toEqual({
      params: { token: 'token-1', token_type_hint: 'access_token' },
      authorization: 'Basic abc',
    });
  });

  it('should return an empty authorization when the request has no Authorization header', async () => {
    const input = await introspectionRequestOf(
      formPost('/introspect', { token: 'token-1', client_id: 'rs-1', client_secret: 's' }),
    );

    expect(parseIntrospectionRequest(input)).toEqual({
      params: { token: 'token-1', client_id: 'rs-1', client_secret: 's' },
      authorization: '',
    });
  });

  it('should take the last value of a repeated parameter', () => {
    const input = { contentType: FORM, authorization: null, body: 'token=token-1&token=token-2' };

    expect(parseIntrospectionRequest(input).params).toEqual({ token: 'token-2' });
  });

  // RFC 7662 §2.1: the request body is application/x-www-form-urlencoded.
  it('should reject a JSON body with a 400 invalid_request', async () => {
    const input = await introspectionRequestOf(
      requestTo('/introspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: 'token-1' }),
      }),
    );

    const parsing = () => parseIntrospectionRequest(input);

    expect(parsing).toThrow(IntrospectionEndpointError);
    expect(parsing).toThrow(
      expect.objectContaining({
        response: {
          status: 400,
          body: { error: 'invalid_request', error_description: 'Content-Type must be application/x-www-form-urlencoded' },
        },
      }),
    );
  });

  // RFC 6749 §5.2: a body the OP could not read is its own failure, answered with server_error.
  it('should throw an Error that is not an IntrospectionEndpointError for a form body that could not be read', () => {
    const parsing = () => parseIntrospectionRequest({ contentType: FORM, authorization: null, body: null });

    expect(parsing).toThrow(Error);
    expect(parsing).not.toThrow(IntrospectionEndpointError);
  });
});
