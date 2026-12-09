import { describe, expect, it } from 'vitest';
import { respondToken } from './respond.js';

describe('respondToken', () => {
  // RFC 6749 §5.1: the response is JSON and MUST NOT be cached.
  it('should describe the status and the JSON body with the no-store and no-cache headers', () => {
    const response = respondToken({ status: 200, body: { access_token: 'at-1', token_type: 'Bearer' } });

    expect(response.status).toBe(200);
    expect(response.headers).toEqual({ 'Cache-Control': 'no-store', Pragma: 'no-cache' });
    expect(response.body).toEqual({ access_token: 'at-1', token_type: 'Bearer' });
    expect(response.text).toBeUndefined();
  });

  // RFC 6750 §3: e.g. the WWW-Authenticate header of a 401.
  it('should add the headers the response carries', () => {
    const response = respondToken({
      status: 401,
      body: { error: 'invalid_client' },
      headers: { 'WWW-Authenticate': 'Basic realm="Client Authentication"' },
    });

    expect(response.status).toBe(401);
    expect(response.headers).toMatchObject({ 'WWW-Authenticate': 'Basic realm="Client Authentication"' });
    expect(response.headers).toMatchObject({ 'Cache-Control': 'no-store' });
  });
});
