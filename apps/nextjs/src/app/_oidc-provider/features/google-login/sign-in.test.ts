import type { AuthTransaction } from '@maronn-openid-connect/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMapKvDatabase } from '../../../../test-support/databases';
import { createProviderConfig } from '../../config';
import { createProviderStores } from '../../db/kv/stores';
import type { GoogleLoginConfig } from './config';
import { buildGoogleSignIn } from './sign-in';
import { createGoogleLoginNonceStore } from './store';

/** 2026-01-01T00:00:00Z: every test runs on this clock. */
const NOW_MS = Date.UTC(2026, 0, 1);
const NONCE = /^[A-Za-z0-9_-]{43}$/;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW_MS);
});

afterEach(() => {
  vi.useRealTimers();
});

/** An authorization request waiting on the login page for ten more minutes. */
function transaction(overrides: Partial<AuthTransaction> = {}): AuthTransaction {
  return {
    clientId: 'rp-1',
    redirectUri: 'https://rp.example.com/callback',
    redirectUriExplicit: true,
    responseType: 'code',
    scope: 'openid',
    csrfToken: 'csrf-1',
    createdAt: NOW_MS,
    expiresAt: NOW_MS + 600_000,
    failedAttempts: 0,
    ...overrides,
  };
}

/** The dependencies buildGoogleSignIn() reads: config.googleLogin as given, and the nonce store on a database of the test. */
function signInDependencies(googleLogin?: GoogleLoginConfig) {
  const db = createMapKvDatabase();
  const stores = createProviderStores(db);
  return {
    db,
    stores,
    deps: {
      config: createProviderConfig({ issuer: 'https://op.example.com', googleLogin }),
      googleLoginNonceStore: createGoogleLoginNonceStore(stores.upstreamLoginStore),
    },
  };
}

describe('buildGoogleSignIn', () => {
  it('should build nothing and issue no nonce while config.googleLogin is not set', async () => {
    const { db, deps } = signInDependencies();

    expect(await buildGoogleSignIn(deps, 'txn-1', transaction())).toBeUndefined();
    expect(db.entries()).toEqual([]);
  });

  // GIS redirect mode: Google posts the ID token to data-login_uri, and echoes
  // data-nonce in it, which leads the callback back to this transaction.
  it('should build the redirect-mode attributes with a nonce bound to the transaction until it expires', async () => {
    const { deps, stores } = signInDependencies({ clientId: 'google-client-id', hostedDomain: 'example.com' });

    const attributes = await buildGoogleSignIn(deps, 'txn-1', transaction({ loginHint: 'alice@gmail.com' }));
    const { 'data-nonce': nonce = '', ...others } = attributes ?? {};

    expect(others).toEqual({
      id: 'g_id_onload',
      'data-client_id': 'google-client-id',
      'data-ux_mode': 'redirect',
      'data-login_uri': 'https://op.example.com/login/google',
      // OIDC Core 1.0 §3.1.2.1: login_hint is passed on so Google can preselect the account.
      'data-login_hint': 'alice@gmail.com',
      'data-hd': 'example.com',
    });
    expect(nonce).toMatch(NONCE);
    expect(await stores.upstreamLoginStore.find(nonce)).toEqual({
      provider: 'google',
      transactionId: 'txn-1',
      expiresAt: NOW_MS + 600_000,
    });
  });

  it('should leave out data-login_hint and data-hd when there is no login_hint and no hosted domain', async () => {
    const { deps } = signInDependencies({ clientId: 'google-client-id' });

    const attributes = await buildGoogleSignIn(deps, 'txn-1', transaction());

    expect(Object.keys(attributes ?? {})).toEqual([
      'id',
      'data-client_id',
      'data-ux_mode',
      'data-login_uri',
      'data-nonce',
    ]);
  });

  // data-hd takes one domain: with several, the account chooser is not narrowed
  // (the callback still checks hd against all of them).
  it('should leave out data-hd when several hosted domains are accepted', async () => {
    const { deps } = signInDependencies({ clientId: 'google-client-id', hostedDomain: ['a.example.com', 'b.example.com'] });

    const attributes = await buildGoogleSignIn(deps, 'txn-1', transaction());

    expect(attributes?.['data-hd']).toBeUndefined();
  });

  it('should replace the nonce of an earlier render of the same transaction with a new one', async () => {
    const { deps, stores } = signInDependencies({ clientId: 'google-client-id' });
    const first = (await buildGoogleSignIn(deps, 'txn-1', transaction()))?.['data-nonce'] ?? '';

    const second = (await buildGoogleSignIn(deps, 'txn-1', transaction()))?.['data-nonce'] ?? '';

    expect(second).not.toBe(first);
    expect(await stores.upstreamLoginStore.find(first)).toBeUndefined();
    expect(await stores.upstreamLoginStore.find(second)).toEqual({
      provider: 'google',
      transactionId: 'txn-1',
      expiresAt: NOW_MS + 600_000,
    });
  });
});
