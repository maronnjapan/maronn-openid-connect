import { describe, expect, it } from 'vitest';
import { providerRequestTo } from '../test-support/context.js';
import { corsHeaders, corsPolicyOf, resolveCorsOrigin, type CorsPolicy } from './cors.js';

const RP_ORIGIN = 'https://rp.example.com';
const OTHER_ORIGIN = 'https://other.example.com';

describe('resolveCorsOrigin', () => {
  describe("'*'", () => {
    it('should answer * for any request origin', () => {
      expect(resolveCorsOrigin(RP_ORIGIN, '*')).toBe('*');
    });

    it('should answer * for a request without Origin', () => {
      expect(resolveCorsOrigin(undefined, '*')).toBe('*');
    });
  });

  describe('A single origin', () => {
    it('should answer the configured origin for that origin', () => {
      expect(resolveCorsOrigin(RP_ORIGIN, RP_ORIGIN)).toBe(RP_ORIGIN);
    });

    // The browser compares the answered origin with its own and blocks a mismatch (Fetch Standard §3.2).
    it('should answer the configured origin for another origin too', () => {
      expect(resolveCorsOrigin(OTHER_ORIGIN, RP_ORIGIN)).toBe(RP_ORIGIN);
    });
  });

  describe('A list of origins', () => {
    it('should answer the request origin when the list contains it', () => {
      expect(resolveCorsOrigin(OTHER_ORIGIN, [RP_ORIGIN, OTHER_ORIGIN])).toBe(OTHER_ORIGIN);
    });

    it('should answer nothing for an origin the list does not contain', () => {
      expect(resolveCorsOrigin('https://evil.example.com', [RP_ORIGIN, OTHER_ORIGIN])).toBeUndefined();
    });

    it('should answer nothing for a request without Origin', () => {
      expect(resolveCorsOrigin(undefined, [RP_ORIGIN])).toBeUndefined();
    });

    it('should answer nothing when the list is empty', () => {
      expect(resolveCorsOrigin(RP_ORIGIN, [])).toBeUndefined();
    });
  });
});

// Fetch Standard §3.2 (CORS protocol): the headers of a CORS response.
describe('corsHeaders', () => {
  const POLICY: CorsPolicy = {
    origins: '*',
    allowMethods: ['POST', 'GET', 'OPTIONS'],
    allowHeaders: ['Authorization', 'Content-Type'],
    maxAge: 600,
  };

  function headersFor(origin: string, policy: Partial<CorsPolicy> = {}): Record<string, string> {
    return corsHeaders(providerRequestTo('/token', { headers: { Origin: origin } }), { ...POLICY, ...policy });
  }

  it('should name the origin, the methods, the request headers and how long to cache them', () => {
    expect(headersFor(RP_ORIGIN)).toEqual({
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST,GET,OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization,Content-Type',
      'Access-Control-Max-Age': '600',
      Vary: 'Origin',
    });
  });

  it('should echo a listed request origin', () => {
    const headers = headersFor(RP_ORIGIN, { origins: [RP_ORIGIN] });

    expect(headers['Access-Control-Allow-Origin']).toBe(RP_ORIGIN);
    expect(headers.Vary).toBe('Origin');
  });

  // The answer depends on Origin, so caches must key on it even when no origin is allowed.
  it('should leave Access-Control-Allow-Origin out for an origin not on the list and still send Vary: Origin', () => {
    expect(headersFor('https://evil.example.com', { origins: [RP_ORIGIN] })).toEqual({
      'Access-Control-Allow-Methods': 'POST,GET,OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization,Content-Type',
      'Access-Control-Max-Age': '600',
      Vary: 'Origin',
    });
  });

  // Fetch Standard §3.2.3: the response headers a browser lets the client read.
  it('should name the headers the client may read in Access-Control-Expose-Headers', () => {
    const headers = headersFor(RP_ORIGIN, { exposeHeaders: ['WWW-Authenticate', 'X-Example-Nonce'] });

    expect(headers['Access-Control-Expose-Headers']).toBe('WWW-Authenticate,X-Example-Nonce');
  });

  it('should send no Access-Control-Expose-Headers when exposeHeaders is empty', () => {
    expect(headersFor(RP_ORIGIN, { exposeHeaders: [] })).not.toHaveProperty('Access-Control-Expose-Headers');
  });
});

describe('corsPolicyOf', () => {
  // OAuth 2.1 §4.2; the headers are those of the dpop extension (RFC 9449 §4.1 / §7.1 / §8).
  it('should allow the configured origins and the headers of the features on a protected endpoint', () => {
    expect(corsPolicyOf('protected', [RP_ORIGIN])).toEqual({
      origins: [RP_ORIGIN],
      allowMethods: ['POST', 'GET', 'OPTIONS'],
      allowHeaders: ['Authorization', 'Content-Type', 'DPoP'],
      exposeHeaders: ['WWW-Authenticate', 'DPoP-Nonce'],
      maxAge: 600,
    });
  });

  // OIDC Discovery 1.0 §4 / RFC 8414 §3: the metadata documents are public.
  it('should allow every origin to GET a public document, whatever the configured origins are', () => {
    expect(corsPolicyOf('public', [RP_ORIGIN])).toEqual({
      origins: '*',
      allowMethods: ['GET', 'OPTIONS'],
      allowHeaders: ['Content-Type'],
      maxAge: 600,
    });
  });
});
