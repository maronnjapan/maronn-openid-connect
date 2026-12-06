import { describe, expect, it } from 'vitest';
import { respondToken } from './respond.js';

describe('respondToken', () => {
  // RFC 6749 §5.1: the response MUST NOT be cached.
  it('should keep the status and body and add the no-store and no-cache headers', () => {
    const response = respondToken({ status: 200, body: { access_token: 'at-1', token_type: 'Bearer' } });

    expect(response).toEqual({
      status: 200,
      body: { access_token: 'at-1', token_type: 'Bearer' },
      headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' },
    });
  });

  // RFC 6750 §3: e.g. the WWW-Authenticate header of a 401.
  it('should keep the headers the response carries beside the no-store pair', () => {
    const response = respondToken({
      status: 401,
      body: { error: 'invalid_client' },
      headers: { 'WWW-Authenticate': 'Basic realm="Client Authentication"' },
    });

    expect(response.status).toBe(401);
    expect(response.headers).toEqual({
      'Cache-Control': 'no-store',
      Pragma: 'no-cache',
      'WWW-Authenticate': 'Basic realm="Client Authentication"',
    });
  });
});
