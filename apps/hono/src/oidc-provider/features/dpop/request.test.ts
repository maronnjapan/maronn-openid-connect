import { describe, expect, it } from 'vitest';
import { dpopProofOf } from './request.js';

const TOKEN_ENDPOINT = 'https://op.example.com/token';

describe('dpopProofOf', () => {
  it('should return the DPoP header value and the method of the request', () => {
    const request = new Request(TOKEN_ENDPOINT, { method: 'POST', headers: { DPoP: 'header.payload.signature' } });

    expect(dpopProofOf(request)).toEqual({ dpop: 'header.payload.signature', method: 'POST' });
  });

  it('should return null for a request without a DPoP header', () => {
    const request = new Request('https://op.example.com/userinfo');

    expect(dpopProofOf(request)).toEqual({ dpop: null, method: 'GET' });
  });

  // The mapper does not check the value: the steps reject more than one DPoP header (RFC 9449 §4.3),
  // which reaches them as one value joined with ", " (RFC 9110 §5.3).
  it('should return the values of two DPoP fields joined with a comma, as the request carries them', () => {
    const request = new Request(TOKEN_ENDPOINT, { method: 'POST' });
    request.headers.append('DPoP', 'first.proof.signature');
    request.headers.append('DPoP', 'second.proof.signature');

    expect(dpopProofOf(request)).toEqual({ dpop: 'first.proof.signature, second.proof.signature', method: 'POST' });
  });

  it('should return an empty DPoP header as an empty string, not as a missing one', () => {
    const request = new Request(TOKEN_ENDPOINT, { method: 'POST', headers: { DPoP: '' } });

    expect(dpopProofOf(request)).toEqual({ dpop: '', method: 'POST' });
  });
});
