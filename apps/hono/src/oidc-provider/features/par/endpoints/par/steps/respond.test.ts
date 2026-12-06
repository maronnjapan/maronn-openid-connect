import { describe, expect, it } from 'vitest';
import { respondPar } from './respond.js';

describe('respondPar', () => {
  // RFC 9126 §2.2: the response is not cacheable.
  it('should keep the status and JSON body and add no-cache, no-store headers', () => {
    expect(
      respondPar({ status: 201, body: { request_uri: 'urn:ietf:params:oauth:request_uri:abc', expires_in: 60 } }),
    ).toEqual({
      status: 201,
      body: { request_uri: 'urn:ietf:params:oauth:request_uri:abc', expires_in: 60 },
      headers: { 'Cache-Control': 'no-cache, no-store', Pragma: 'no-cache' },
    });
  });

  it('should add the headers of the response', () => {
    const response = respondPar({
      status: 401,
      body: { error: 'invalid_client' },
      headers: { 'WWW-Authenticate': 'Basic realm="Client Authentication"' },
    });

    expect(response.headers).toEqual({
      'Cache-Control': 'no-cache, no-store',
      Pragma: 'no-cache',
      'WWW-Authenticate': 'Basic realm="Client Authentication"',
    });
  });

  it('should keep a header of the response over the no-cache header of the same name', () => {
    const response = respondPar({ status: 200, body: {}, headers: { 'Cache-Control': 'no-store' } });

    expect(response.headers?.['Cache-Control']).toBe('no-store');
  });
});
