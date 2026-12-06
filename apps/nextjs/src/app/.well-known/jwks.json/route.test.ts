import type { SigningKeyProvider } from '@maronn-openid-connect/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestTo } from '../../../test-support/context';
import { loadSigningKeys } from '../../_oidc-provider/provider';
import { GET } from './route';

const JWKS_PATH = '/.well-known/jwks.json';
const RP_ORIGIN = 'https://rp.example.com';

/** The signing key provider that provider.ts keeps on globalThis. */
function signingKeyProvider(): SigningKeyProvider {
  return (globalThis as typeof globalThis & { __oidcSigningKeyProvider: SigningKeyProvider }).__oidcSigningKeyProvider;
}

describe('jwks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // RFC 7517 §5: the public key of each signing key, cacheable, and readable from any origin.
  it('should answer the public keys of the signing keys as a cacheable JWK Set that any origin can read', async () => {
    const [key] = (await loadSigningKeys()).general;

    const response = await GET(requestTo(JWKS_PATH, { headers: { Origin: RP_ORIGIN } }));

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect((await response.json()).keys).toEqual([
      { kty: 'RSA', n: key.publicJwk.n, e: key.publicJwk.e, kid: key.keyId, use: 'sig', alg: 'RS256' },
    ]);
  });

  it('should answer 503 server_error that any origin can read when the signing keys cannot be loaded', async () => {
    vi.spyOn(signingKeyProvider(), 'getSigningKeys').mockRejectedValue(new Error('the key store is down'));

    const response = await GET(requestTo(JWKS_PATH, { headers: { Origin: RP_ORIGIN } }));

    expect(response.status).toBe(503);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
  });

  // A key that cannot be exported is a configuration problem of the OP, never the caller's.
  it('should answer 500 server_error when a signing key cannot be exported as a JWK', async () => {
    const [key] = (await loadSigningKeys()).general;
    // A public JWK without its exponent (e) passes the checks of the key set, and cannot be imported.
    vi.spyOn(signingKeyProvider(), 'getSigningKeys').mockResolvedValue([
      { ...key, publicJwk: { kty: 'RSA', n: key.publicJwk.n } },
    ]);

    const response = await GET(requestTo(JWKS_PATH));

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'server_error' });
  });
});
