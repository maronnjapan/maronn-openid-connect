import type { SigningKeyProvider } from '@maronn-openid-connect/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cibaAuthenticationRequestStore, cibaLoginTransactionStore } from './features/ciba/store';
import { deviceAuthorizationStore } from './features/device-authorization-grant/store';
import {
  acrResolver,
  assembledDependencies,
  clientKeyResolver,
  clientResolver,
  config,
  dependencies,
  loadSigningKeys,
  outboundFetch,
  resolvers,
  stores,
} from './provider';

/** The signing key provider that provider.ts keeps on globalThis. */
function signingKeyProvider(): SigningKeyProvider {
  return (globalThis as typeof globalThis & { __oidcSigningKeyProvider: SigningKeyProvider }).__oidcSigningKeyProvider;
}

describe('dependencies', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should return the values of provider.ts, those the steps of every provider read', async () => {
    const deps = await dependencies();

    expect(deps?.config).toBe(config);
    expect(deps?.clientResolver).toBe(clientResolver);
    expect(deps?.clientKeyResolver).toBe(clientKeyResolver);
    expect(deps?.outboundFetch).toBe(outboundFetch);
    expect(deps?.acrResolver).toBe(acrResolver);
    expect(deps?.stores).toBe(stores);
    expect(deps?.authCodeStore).toBe(stores.authCodeStore);
    expect(deps?.refreshTokenStore).toBe(stores.refreshTokenStore);
    expect(deps?.clientAssertionJtiStore).toBe(stores.clientAssertionJtiStore);
    expect(deps?.accessTokenResolver).toBe(resolvers.accessTokenResolver);
    expect(deps?.sessionResolver).toBe(resolvers.sessionResolver);
    expect(deps?.consentResolver).toBe(resolvers.consentResolver);
  });

  // OIDC Core 1.0 §10.1: the keys of each purpose, as loadSigningKeys() loads them for the request.
  it('should return the signing keys of each purpose', async () => {
    const keys = await loadSigningKeys();

    const deps = await dependencies();

    expect(deps?.signingKeys).toEqual(keys.general);
    expect(deps?.idTokenSigningKeys).toEqual(keys.idToken);
    expect(deps?.userinfoSigningKeys).toEqual(keys.userinfo);
  });

  it('should return the dependencies the enabled features add', async () => {
    const deps = await dependencies();

    expect(deps?.deviceAuthorizationStore).toBe(deviceAuthorizationStore);
    expect(deps?.cibaAuthenticationRequestStore).toBe(cibaAuthenticationRequestStore);
    expect(deps?.cibaLoginTransactionStore).toBe(cibaLoginTransactionStore);
  });

  it('should return undefined when the signing keys cannot be loaded', async () => {
    vi.spyOn(signingKeyProvider(), 'getSigningKeys').mockRejectedValue(new Error('the key store is down'));

    expect(await dependencies()).toBeUndefined();
  });

  // OIDC Core 1.0 §10.1: a new token is signed with the first key of the set.
  it('should return undefined when the signing key set is empty', async () => {
    vi.spyOn(signingKeyProvider(), 'getSigningKeys').mockResolvedValue([]);

    expect(await dependencies()).toBeUndefined();
  });
});

describe('assembledDependencies', () => {
  it('should hold the dependencies of dependencies() apart from the signing keys', async () => {
    const deps = await dependencies();
    const {
      signingKeys: _signingKeys,
      idTokenSigningKeys: _idTokenSigningKeys,
      userinfoSigningKeys: _userinfoSigningKeys,
      ...assembled
    } = deps ?? { signingKeys: [], idTokenSigningKeys: [], userinfoSigningKeys: [] };

    expect(assembledDependencies).toStrictEqual(assembled);
    expect(assembledDependencies).not.toHaveProperty('signingKeys');
  });
});
