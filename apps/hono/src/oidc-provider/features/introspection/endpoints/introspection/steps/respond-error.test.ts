import {
  IntrospectionError,
  IntrospectionErrorCode,
  TokenError,
  TokenErrorCode,
} from '../../../../../core/index.js';
import { describe, expect, it } from 'vitest';
import { IntrospectionEndpointError } from '../response.js';
import { respondIntrospectionError } from './respond-error.js';

describe('respondIntrospectionError', () => {
  it('should answer the fixed response of an IntrospectionEndpointError', () => {
    const error = new IntrospectionEndpointError({
      status: 400,
      body: { error: 'invalid_request', error_description: 'bad' },
    });

    const response = respondIntrospectionError(error);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'invalid_request', error_description: 'bad' });
  });

  // RFC 6749 §5.2: a failed client authentication is a 401 with a Basic challenge.
  it('should answer a TokenError invalid_client with 401 and a WWW-Authenticate challenge', () => {
    const response = respondIntrospectionError(
      new TokenError(TokenErrorCode.InvalidClient, 'Client authentication failed'),
    );

    expect(response.status).toBe(401);
    expect(response.headers).toMatchObject({
      'WWW-Authenticate': 'Basic realm="Client Authentication"',
      'Cache-Control': 'no-store',
    });
    expect(response.body).toEqual({
      error: 'invalid_client',
      error_description: 'Client authentication failed',
    });
  });

  // RFC 7662 §2.3.
  it('should answer an IntrospectionError invalid_request with 400 and no WWW-Authenticate', () => {
    const response = respondIntrospectionError(
      new IntrospectionError(IntrospectionErrorCode.InvalidRequest, 'Missing required parameter: token'),
    );

    expect(response.status).toBe(400);
    expect(response.headers).not.toHaveProperty('WWW-Authenticate');
    expect(response.body).toEqual({
      error: 'invalid_request',
      error_description: 'Missing required parameter: token',
    });
  });

  it('should answer an unexpected error with 500 server_error', () => {
    const response = respondIntrospectionError(new Error('database down'));

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: 'server_error' });
  });
});
