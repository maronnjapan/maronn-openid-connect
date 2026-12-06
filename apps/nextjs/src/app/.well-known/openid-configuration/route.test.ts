import type { SigningKeyProvider } from '@maronn-openid-connect/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEST_ISSUER, requestTo } from '../../../test-support/context';
import { GET } from './route';

const DISCOVERY_PATH = '/.well-known/openid-configuration';
const RP_ORIGIN = 'https://rp.example.com';

/** Make the signing key provider that provider.ts keeps on globalThis fail to load the keys. */
function failToLoadSigningKeys(): void {
  const registry = globalThis as typeof globalThis & { __oidcSigningKeyProvider: SigningKeyProvider };
  vi.spyOn(registry.__oidcSigningKeyProvider, 'getSigningKeys').mockRejectedValue(new Error('the key store is down'));
}

describe('discovery', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // OIDC Discovery 1.0 §4.2 / RFC 8414 §3.2: the metadata of the issuer, cacheable, and readable from any origin.
  it('should answer the metadata of the issuer as cacheable JSON that any origin can read', async () => {
    const response = await GET(requestTo(DISCOVERY_PATH, { headers: { Origin: RP_ORIGIN } }));

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(await response.json()).toMatchObject({
      issuer: TEST_ISSUER,
      authorization_endpoint: `${TEST_ISSUER}/authorize`,
      token_endpoint: `${TEST_ISSUER}/token`,
      jwks_uri: `${TEST_ISSUER}/.well-known/jwks.json`,
      code_challenge_methods_supported: ['S256'],
    });
  });

  // OIDC Core 1.0 §15.1 / §5.3.2: the algorithms of the registered ID Token and UserInfo keys.
  it('should advertise the signing algorithms of the ID Token and UserInfo keys', async () => {
    const response = await GET(requestTo(DISCOVERY_PATH));

    expect(await response.json()).toMatchObject({
      id_token_signing_alg_values_supported: ['RS256'],
      userinfo_signing_alg_values_supported: ['RS256'],
    });
  });

  // OIDC Discovery 1.0 §3: code, then the response types of the enabled features.
  it('should advertise code and the response types of the enabled features', async () => {
    const response = await GET(requestTo(DISCOVERY_PATH));

    expect((await response.json()).response_types_supported).toEqual([
      'code',
      'id_token',
      'id_token token',
      'code id_token',
      'code token',
      'code id_token token',
    ]);
  });

  it('should answer 503 server_error that any origin can read when the signing keys cannot be loaded', async () => {
    failToLoadSigningKeys();

    const response = await GET(requestTo(DISCOVERY_PATH, { headers: { Origin: RP_ORIGIN } }));

    expect(response.status).toBe(503);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
  });
});
