import { describe, expect, it } from 'vitest';
import { respondBackchannelAuthentication } from './respond.js';

describe('respondBackchannelAuthentication', () => {
  // CIBA Core 1.0 §7.3: the authentication request acknowledgement.
  // RFC 6749 §5.1: auth_req_id is a credential, so the response must not be cached.
  it('should answer 200 with the acknowledgement as JSON, marked no-store', () => {
    expect(respondBackchannelAuthentication({ auth_req_id: 'auth-req-1', expires_in: 120, interval: 5 })).toEqual({
      status: 200,
      body: { auth_req_id: 'auth-req-1', expires_in: 120, interval: 5 },
      headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' },
    });
  });
});
