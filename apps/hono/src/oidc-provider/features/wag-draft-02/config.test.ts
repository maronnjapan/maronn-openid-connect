import type { JwkSet } from '@maronn-openid-connect/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveWagDraft02IssuerKeys, wagDraft02Config, type WagDraft02RegistrationConfig } from './config.js';

const defaults = { ...wagDraft02Config };
const widpJwks: JwkSet = { keys: [{ kty: 'EC', crv: 'P-256', use: 'sig', alg: 'ES256', kid: 'key-2026-10', x: 'x', y: 'y' }] };

afterEach(() => {
  Object.assign(wagDraft02Config, defaults);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** A fetch that answers every request with the JWK Set. */
function stubJwksFetch(response: () => Response = () => Response.json(widpJwks)) {
  const fetch = vi.fn(async (_input: string | URL | Request) => response());
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

/** A registration whose keys are at a URL; each test uses a URL of its own, since fetched keys are cached. */
function registration(overrides: Partial<WagDraft02RegistrationConfig> = {}): WagDraft02RegistrationConfig {
  return {
    id: 'acme',
    issuer: 'https://acme.agents.platform.example',
    permissions: () => ({ scopes: [], resources: [] }),
    ...overrides,
  };
}

describe('wagDraft02Config', () => {
  // Fail safe: no assertion is accepted until a Workload Identity Provider is registered.
  it('should register no Workload Identity Provider, require https and link nothing by default', () => {
    expect(wagDraft02Config).toEqual({ registrations: [], allowInsecureIssuers: false, errorUris: {} });
  });
});

describe('resolveWagDraft02IssuerKeys', () => {
  // WAG draft-02 §6.1: a JWK Set entered directly.
  it('should return the JWK Set entered in the registration without fetching', async () => {
    const fetch = stubJwksFetch();

    const jwks = await resolveWagDraft02IssuerKeys(
      registration({ jwks: widpJwks, jwksUri: 'https://acme.agents.platform.example/inline/jwks.json' }),
    );

    expect(jwks).toBe(widpJwks);
    expect(fetch).not.toHaveBeenCalled();
  });

  // WAG draft-02 §6.1: a JWK Set URL the Authorization Server fetches over HTTPS.
  it('should fetch the JWK Set from the jwksUri of the registration', async () => {
    const fetch = stubJwksFetch();
    const jwksUri = 'https://acme.agents.platform.example/fetch/jwks.json';

    const jwks = await resolveWagDraft02IssuerKeys(registration({ jwksUri }));

    expect(jwks).toEqual(widpJwks);
    expect(fetch.mock.calls.map(([input]) => input)).toEqual([jwksUri]);
  });

  it('should reuse a fetched JWK Set for 300 seconds and fetch it again afterwards', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.UTC(2026, 0, 1));
    const fetch = stubJwksFetch();
    const widp = registration({ jwksUri: 'https://acme.agents.platform.example/cache/jwks.json' });

    await resolveWagDraft02IssuerKeys(widp);
    vi.setSystemTime(Date.UTC(2026, 0, 1) + 299_000);
    await resolveWagDraft02IssuerKeys(widp);
    const callsWithinTtl = fetch.mock.calls.length;
    vi.setSystemTime(Date.UTC(2026, 0, 1) + 300_000);
    await resolveWagDraft02IssuerKeys(widp);

    expect([callsWithinTtl, fetch.mock.calls.length]).toEqual([1, 2]);
  });

  it('should fail for a jwksUri that is not https', async () => {
    const fetch = stubJwksFetch();

    await expect(
      resolveWagDraft02IssuerKeys(registration({ jwksUri: 'http://acme.agents.platform.example/jwks.json' })),
    ).rejects.toThrow(/jwksUri must be an https URL/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('should fetch an http jwksUri only when insecure issuers are allowed', async () => {
    wagDraft02Config.allowInsecureIssuers = true;
    stubJwksFetch();

    await expect(
      resolveWagDraft02IssuerKeys(registration({ issuer: 'http://localhost:4000', jwksUri: 'http://localhost:4000/jwks.json' })),
    ).resolves.toEqual(widpJwks);
  });

  it('should fail for a registration without keys', async () => {
    await expect(resolveWagDraft02IssuerKeys(registration())).rejects.toThrow(/neither jwks nor jwksUri/);
  });

  it('should fail when the JWK Set cannot be fetched', async () => {
    stubJwksFetch(() => new Response('not found', { status: 404 }));

    await expect(
      resolveWagDraft02IssuerKeys(registration({ jwksUri: 'https://acme.agents.platform.example/missing/jwks.json' })),
    ).rejects.toThrow(/failed with status 404/);
  });

  it('should fail when the response is not a JWK Set', async () => {
    stubJwksFetch(() => Response.json({ issuer: 'https://acme.agents.platform.example' }));

    await expect(
      resolveWagDraft02IssuerKeys(registration({ jwksUri: 'https://acme.agents.platform.example/metadata' })),
    ).rejects.toThrow(/has no keys/);
  });
});
