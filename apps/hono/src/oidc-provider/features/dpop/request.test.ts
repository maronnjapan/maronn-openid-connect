import { describe, expect, it } from 'vitest';
import { requestTo } from '../../../test-support/context.js';
import { dpopProofOf } from './request.js';

describe('dpopProofOf', () => {
  it('should return the method of the request and the value of its DPoP header', () => {
    const request = requestTo('/token', { method: 'POST', headers: { DPoP: 'header.payload.signature' } });

    expect(dpopProofOf(request)).toEqual({ method: 'POST', proof: 'header.payload.signature' });
  });

  it('should return a null proof for a request without a DPoP header', () => {
    expect(dpopProofOf(requestTo('/userinfo'))).toEqual({ method: 'GET', proof: null });
  });

  // RFC 9449 §4.3: two DPoP headers are rejected by the step, which reads them as one value joined with a comma.
  it('should return the values of two DPoP headers as one value joined with a comma', () => {
    const headers = new Headers();
    headers.append('DPoP', 'first.proof.jwt');
    headers.append('DPoP', 'second.proof.jwt');

    expect(dpopProofOf(requestTo('/token', { method: 'POST', headers })).proof).toBe('first.proof.jwt, second.proof.jwt');
  });
});
