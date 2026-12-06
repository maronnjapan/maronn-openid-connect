import { RevocationError, RevocationErrorCode, TokenError, TokenErrorCode } from '@maronn-openid-connect/core';
import { describe, expect, it } from 'vitest';
import { RevocationEndpointError } from '../response.js';
import { respondRevocationError } from './respond-error.js';

describe('respondRevocationError', () => {
  it('should answer the fixed response and headers of a RevocationEndpointError, uncached', () => {
    const error = new RevocationEndpointError({
      status: 400,
      body: { error: 'invalid_request', error_description: 'bad' },
      headers: { 'X-Reason': 'malformed' },
    });

    expect(respondRevocationError(error)).toEqual({
      status: 400,
      body: { error: 'invalid_request', error_description: 'bad' },
      headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache', 'X-Reason': 'malformed' },
    });
  });

  // RFC 6749 §5.2: a failed client authentication is a 401 with a Basic challenge.
  it('should answer a TokenError invalid_client with 401 and a WWW-Authenticate challenge', () => {
    const response = respondRevocationError(new TokenError(TokenErrorCode.InvalidClient, 'Client authentication failed'));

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

  // RFC 7009 §2.2.1.
  it('should answer a RevocationError invalid_grant with 400 and no WWW-Authenticate', () => {
    const response = respondRevocationError(
      new RevocationError(RevocationErrorCode.InvalidGrant, 'Token was not issued to the requesting client'),
    );

    expect(response).toEqual({
      status: 400,
      body: { error: 'invalid_grant', error_description: 'Token was not issued to the requesting client' },
      headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' },
    });
  });

  it('should answer an unexpected error with an uncached 500 server_error', () => {
    expect(respondRevocationError(new Error('database down'))).toEqual({
      status: 500,
      body: { error: 'server_error' },
      headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' },
    });
  });
});
