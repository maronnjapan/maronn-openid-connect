import { describe, expect, it } from 'vitest';
import { respondPar } from './respond.js';

describe('respondPar', () => {
  // RFC 9126 §2.2: the response is not cacheable.
  it('should answer the status and JSON body with no-cache, no-store headers', () => {
    const response = respondPar({
      status: 201,
      body: { request_uri: 'urn:ietf:params:oauth:request_uri:abc', expires_in: 60 },
    });

    expect(response.status).toBe(201);
    expect(response.headers).toEqual({ 'Cache-Control': 'no-cache, no-store', Pragma: 'no-cache' });
    expect(response.body).toEqual({ request_uri: 'urn:ietf:params:oauth:request_uri:abc', expires_in: 60 });
  });

  it('should add the headers of the response', () => {
    const response = respondPar({
      status: 401,
      body: { error: 'invalid_client' },
      headers: { 'WWW-Authenticate': 'Basic realm="Client Authentication"' },
    });

    expect(response.headers).toMatchObject({ 'WWW-Authenticate': 'Basic realm="Client Authentication"' });
  });
});
