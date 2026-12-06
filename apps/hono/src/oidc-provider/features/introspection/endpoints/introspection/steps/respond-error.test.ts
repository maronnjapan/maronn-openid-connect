import {
  IntrospectionError,
  IntrospectionErrorCode,
  TokenError,
  TokenErrorCode,
} from '@maronn-openid-connect/core';
import { describe, expect, it } from 'vitest';
import { IntrospectionEndpointError } from '../response.js';
import { respondIntrospectionError } from './respond-error.js';

describe('respondIntrospectionError', () => {
  it('should answer the fixed response of an IntrospectionEndpointError, uncached', () => {
    const error = new IntrospectionEndpointError({
      status: 400,
      body: { error: 'invalid_request', error_description: 'bad' },
    });

    expect(respondIntrospectionError(error)).toEqual({
      status: 400,
      body: { error: 'invalid_request', error_description: 'bad' },
      headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' },
    });
  });

  // RFC 6749 §5.2: a failed client authentication is a 401 with a Basic challenge.
  it('should answer a TokenError invalid_client with 401 and a WWW-Authenticate challenge', () => {
    const response = respondIntrospectionError(new TokenError(TokenErrorCode.InvalidClient, 'Client authentication failed'));

    expect(response).toEqual({
      status: 401,
      body: { error: 'invalid_client', error_description: 'Client authentication failed' },
      headers: {
        'Cache-Control': 'no-store',
        Pragma: 'no-cache',
        'WWW-Authenticate': 'Basic realm="Client Authentication"',
      },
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

  it('should answer an unexpected error with an uncached 500 server_error', () => {
    expect(respondIntrospectionError(new Error('database down'))).toEqual({
      status: 500,
      body: { error: 'server_error' },
      headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' },
    });
  });
});
