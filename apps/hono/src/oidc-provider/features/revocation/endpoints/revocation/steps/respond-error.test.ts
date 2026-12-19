import { RevocationError, RevocationErrorCode, TokenError, TokenErrorCode } from '../../../../../core/index.js';
import { describe, expect, it } from 'vitest';
import { RevocationEndpointError } from '../response.js';
import { respondRevocationError } from './respond-error.js';

describe('respondRevocationError', () => {
  it('should answer the fixed response and headers of a RevocationEndpointError', () => {
    const error = new RevocationEndpointError({
      status: 400,
      body: { error: 'invalid_request', error_description: 'bad' },
      headers: { 'X-Reason': 'malformed' },
    });

    const response = respondRevocationError(error);

    expect(response.status).toBe(400);
    expect(response.headers).toMatchObject({ 'X-Reason': 'malformed', 'Cache-Control': 'no-store' });
    expect(response.body).toEqual({ error: 'invalid_request', error_description: 'bad' });
  });

  // RFC 6749 §5.2: a failed client authentication is a 401 with a Basic challenge.
  it('should answer a TokenError invalid_client with 401 and a WWW-Authenticate challenge', () => {
    const response = respondRevocationError(
      new TokenError(TokenErrorCode.InvalidClient, 'Client authentication failed'),
    );

    expect(response.status).toBe(401);
    expect(response.headers).toMatchObject({ 'WWW-Authenticate': 'Basic realm="Client Authentication"' });
    expect(response.body).toEqual({
      error: 'invalid_client',
      error_description: 'Client authentication failed',
    });
  });

  // RFC 7009 §2.2.1.
  it('should answer a RevocationError invalid_grant with 400 and no WWW-Authenticate', () => {
    const response = respondRevocationError(
      new RevocationError(RevocationErrorCode.InvalidGrant, 'Token was not issued to the requesting client'),
    );

    expect(response.status).toBe(400);
    expect(response.headers).not.toHaveProperty('WWW-Authenticate');
    expect(response.headers).toMatchObject({ 'Cache-Control': 'no-store' });
    expect(response.body).toEqual({
      error: 'invalid_grant',
      error_description: 'Token was not issued to the requesting client',
    });
  });

  it('should answer an unexpected error with 500 server_error and no-store', () => {
    const response = respondRevocationError(new Error('database down'));

    expect(response.status).toBe(500);
    expect(response.headers).toMatchObject({ 'Cache-Control': 'no-store' });
    expect(response.body).toEqual({ error: 'server_error' });
  });
});
