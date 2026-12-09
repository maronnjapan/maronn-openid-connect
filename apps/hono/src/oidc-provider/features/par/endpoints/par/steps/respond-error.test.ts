import { ParError } from '@maronn-openid-connect/experimental/par';
import { describe, expect, it } from 'vitest';
import { ParEndpointError } from '../response.js';
import { respondParError } from './respond-error.js';

describe('respondParError', () => {
  it('should answer the fixed response of a ParEndpointError', () => {
    const error = new ParEndpointError({ status: 400, body: { error: 'invalid_request', error_description: 'bad' } });

    const response = respondParError(error);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'invalid_request', error_description: 'bad' });
  });

  // RFC 9126 §2.3 / RFC 6749 §5.2: a failed client authentication is a 401 with a Basic challenge.
  it('should answer invalid_client with 401 and a WWW-Authenticate challenge', () => {
    const response = respondParError(new ParError('invalid_client', 'Client authentication failed'));

    expect(response.status).toBe(401);
    expect(response.headers).toMatchObject({ 'WWW-Authenticate': 'Basic realm="Client Authentication"' });
    expect(response.body).toEqual({
      error: 'invalid_client',
      error_description: 'Client authentication failed',
    });
  });

  it('should answer any other ParError with 400 and no WWW-Authenticate', () => {
    const response = respondParError(new ParError('invalid_scope', 'openid scope is required'));

    expect(response.status).toBe(400);
    expect(response.headers).not.toHaveProperty('WWW-Authenticate');
    expect(response.headers).toMatchObject({ 'Cache-Control': 'no-cache, no-store' });
    expect(response.body).toEqual({ error: 'invalid_scope', error_description: 'openid scope is required' });
  });

  it('should answer an unexpected error with 500 server_error', () => {
    const response = respondParError(new Error('database down'));

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: 'server_error' });
  });
});
