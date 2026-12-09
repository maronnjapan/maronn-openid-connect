import { describe, expect, it } from 'vitest';
import { introspectionAcceptOf } from './request.js';

describe('introspectionAcceptOf', () => {
  // RFC 9701 §4: the caller asks for the JWT response with the Accept header.
  // The mapper does not check the value: the list comes back as it was sent.
  it('should return the value of the Accept header', () => {
    const request = new Request('https://op.example.com/introspect', {
      method: 'POST',
      headers: { Accept: 'application/json, application/token-introspection+jwt;q=0.9' },
    });

    expect(introspectionAcceptOf(request)).toBe('application/json, application/token-introspection+jwt;q=0.9');
  });

  it('should return null when the request has no Accept header', () => {
    const request = new Request('https://op.example.com/introspect', { method: 'POST' });

    expect(introspectionAcceptOf(request)).toBeNull();
  });
});
