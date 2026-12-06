import { ParError } from '@maronn-openid-connect/experimental/par';
import { describe, expect, it } from 'vitest';
import { ParEndpointError } from '../response.js';
import { respondParError } from './respond-error.js';

const NO_CACHE = { 'Cache-Control': 'no-cache, no-store', Pragma: 'no-cache' };

describe('respondParError', () => {
  it('should answer the fixed response of a ParEndpointError, never cached', () => {
    const error = new ParEndpointError({ status: 400, body: { error: 'invalid_request', error_description: 'bad' } });

    expect(respondParError(error)).toEqual({
      status: 400,
      body: { error: 'invalid_request', error_description: 'bad' },
      headers: NO_CACHE,
    });
  });

  // RFC 9126 §2.3 / RFC 6749 §5.2: a failed client authentication is a 401 with a Basic challenge.
  it('should answer invalid_client with 401 and a WWW-Authenticate challenge', () => {
    expect(respondParError(new ParError('invalid_client', 'Client authentication failed'))).toEqual({
      status: 401,
      body: { error: 'invalid_client', error_description: 'Client authentication failed' },
      headers: { ...NO_CACHE, 'WWW-Authenticate': 'Basic realm="Client Authentication"' },
    });
  });

  it('should answer any other ParError with 400 and no WWW-Authenticate', () => {
    expect(respondParError(new ParError('invalid_scope', 'openid scope is required'))).toEqual({
      status: 400,
      body: { error: 'invalid_scope', error_description: 'openid scope is required' },
      headers: NO_CACHE,
    });
  });

  it('should answer an unexpected error with 500 server_error', () => {
    expect(respondParError(new Error('database down'))).toEqual({
      status: 500,
      body: { error: 'server_error' },
      headers: NO_CACHE,
    });
  });
});
