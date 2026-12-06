import { describe, expect, it } from 'vitest';
import { noStore } from './response.js';

describe('noStore', () => {
  // RFC 6749 §5.1 / §5.2: auth_req_id is a credential, so no answer of the endpoint is cached.
  it('should add the no-store and no-cache headers and keep the status and the body', () => {
    expect(noStore({ status: 400, body: { error: 'invalid_request' } })).toEqual({
      status: 400,
      body: { error: 'invalid_request' },
      headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' },
    });
  });

  it('should keep a header of the response over the header of the same name it adds', () => {
    const response = noStore({ status: 200, headers: { 'Cache-Control': 'private', 'X-Reason': 'malformed' } });

    expect(response.headers).toEqual({ 'Cache-Control': 'private', Pragma: 'no-cache', 'X-Reason': 'malformed' });
  });
});
