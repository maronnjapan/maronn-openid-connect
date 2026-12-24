import { describe, expect, it } from 'vitest';
import { providerRequestTo } from '../../../test-support/context.js';
import { mtlsRequestOf } from './request.js';

describe('mtlsRequestOf', () => {
  // RFC 9440 §2.2: the TLS terminator puts the certificate of the handshake into Client-Cert.
  it('should take the Client-Cert header and the DPoP header out of the request', () => {
    const request = providerRequestTo('/token', { method: 'POST', headers: { 'Client-Cert': ':AQID:', DPoP: 'a.b.c' } });

    expect(mtlsRequestOf(request)).toEqual({ clientCert: ':AQID:', dpop: 'a.b.c' });
  });

  it('should give null for the headers the request does not have', () => {
    const request = providerRequestTo('/token', { method: 'POST' });

    expect(mtlsRequestOf(request)).toEqual({ clientCert: null, dpop: null });
  });
});
