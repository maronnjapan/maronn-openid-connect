import type { AuthTransaction } from '@maronn-openid-connect/core';
import { GOOGLE_GSI_CLIENT_SCRIPT_URL } from '@maronn-openid-connect/google-login/sign-in';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createMapKvDatabase } from '../../../../test-support/databases';
import { providerDependencies } from '../../../../test-support/dependencies';
import { createProviderConfig } from '../../config';
import { createProviderStores } from '../../db/kv/stores';
import type { GoogleLoginConfig } from './config';
import { googleLoginMethod } from './login-method';
import { createGoogleLoginNonceStore } from './store';

const ATTRIBUTES = {
  id: 'g_id_onload',
  'data-client_id': 'google-client-id',
  'data-ux_mode': 'redirect',
  'data-login_uri': 'https://op.example.com/login/google',
  'data-nonce': 'nonce-1',
  'data-login_hint': 'alice@gmail.com',
  'data-hd': 'example.com',
} as const;

/** An authorization request waiting on the login page for ten more minutes. */
function transaction(overrides: Partial<AuthTransaction> = {}): AuthTransaction {
  return {
    clientId: 'rp-1',
    redirectUri: 'https://rp.example.com/callback',
    redirectUriExplicit: true,
    responseType: 'code',
    scope: 'openid',
    csrfToken: 'csrf-1',
    createdAt: Date.now(),
    expiresAt: Date.now() + 600_000,
    failedAttempts: 0,
    ...overrides,
  };
}

/** The dependencies of the provider with config.googleLogin as given, and the nonce store on a database of the test. */
async function loginPageDependencies(googleLogin?: GoogleLoginConfig) {
  const db = createMapKvDatabase();
  const stores = createProviderStores(db);
  const deps = await providerDependencies({
    config: createProviderConfig({ issuer: 'https://op.example.com', googleLogin }),
    googleLoginNonceStore: createGoogleLoginNonceStore(stores.upstreamLoginStore),
  });
  return { db, stores, deps };
}

describe('googleLoginMethod', () => {
  it('should be the login method named google', () => {
    expect(googleLoginMethod.id).toBe('google');
  });

  it('should describe nothing and issue no nonce while config.googleLogin is not set', async () => {
    const { db, deps } = await loginPageDependencies();

    expect(await googleLoginMethod.describe(deps, { transactionId: 'txn-1', transaction: transaction() })).toBeUndefined();
    expect(db.entries()).toEqual([]);
  });

  it('should describe the GIS attributes of the transaction, with the nonce it issued for it', async () => {
    const { deps, stores } = await loginPageDependencies({ clientId: 'google-client-id', hostedDomain: 'example.com' });

    const attributes = await googleLoginMethod.describe(deps, {
      transactionId: 'txn-1',
      transaction: transaction({ loginHint: 'alice@gmail.com' }),
    });

    const nonce = attributes?.['data-nonce'] ?? '';
    expect(attributes).toEqual({ ...ATTRIBUTES, 'data-nonce': nonce });
    expect(await stores.upstreamLoginStore.find(nonce)).toMatchObject({ provider: 'google', transactionId: 'txn-1' });
  });

  // GIS redirect mode: the g_id_onload configuration and the g_id_signin
  // element GIS replaces with the button.
  it('should render the g_id_onload configuration and the button element with the attributes it described', () => {
    const html = renderToStaticMarkup(googleLoginMethod.render(ATTRIBUTES));

    expect(html).toBe(
      '<section aria-label="Sign in with Google">' +
        '<div id="g_id_onload" data-client_id="google-client-id" data-ux_mode="redirect" ' +
        'data-login_uri="https://op.example.com/login/google" data-nonce="nonce-1" ' +
        'data-login_hint="alice@gmail.com" data-hd="example.com"></div>' +
        '<div class="g_id_signin" data-type="standard"></div>' +
        '</section>',
    );
  });

  // next/script injects the script on the client, so the static markup has no
  // <script>: the element itself names the GIS client and its loading strategy.
  it('should load the GIS client script once the page is interactive', () => {
    const section = googleLoginMethod.render(ATTRIBUTES) as ReactElement<{ children: ReactElement[] }>;
    const [script] = section.props.children;

    expect(script?.props).toEqual({ src: GOOGLE_GSI_CLIENT_SCRIPT_URL, strategy: 'afterInteractive' });
  });
});
