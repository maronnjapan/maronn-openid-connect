/** @jsxImportSource hono/jsx */
import { describe, expect, it } from 'vitest';
import { contextOf, providerDependencies } from '../../../test-support/context.js';
import { htmlOf, storeTransaction } from '../../../test-support/extensions.js';
import type { GoogleLoginConfig } from './config.js';
import { googleLoginMethod } from './login-method.js';

const ATTRIBUTES = {
  id: 'g_id_onload',
  'data-client_id': 'google-client-id',
  'data-ux_mode': 'redirect',
  'data-login_uri': 'https://op.example.com/login/google',
  'data-nonce': 'nonce-1',
  'data-login_hint': 'alice@gmail.com',
} as const;

/** The dependencies of a provider with config.googleLogin set as given, whose store holds the transaction txn-1. */
async function loginPageDependencies(googleLogin?: GoogleLoginConfig) {
  const { deps, db, stores } = await providerDependencies({ options: { config: googleLogin ? { googleLogin } : {} } });
  const transaction = await storeTransaction(stores, 'txn-1', { loginHint: 'alice@gmail.com' });
  return { deps, db, transaction };
}

describe('googleLoginMethod', () => {
  it('should be the google login method', () => {
    expect(googleLoginMethod.id).toBe('google');
  });

  it('should describe nothing while config.googleLogin is not set', async () => {
    const { deps, transaction } = await loginPageDependencies();

    expect(await googleLoginMethod.describe(deps, { transactionId: 'txn-1', transaction })).toBeUndefined();
  });

  it('should describe the GIS attributes of the transaction, with the nonce it issued', async () => {
    const { deps, db, transaction } = await loginPageDependencies({ clientId: 'google-client-id' });

    const attributes = await googleLoginMethod.describe(deps, { transactionId: 'txn-1', transaction });

    const [nonce] = [...db.upstreamLogins.keys()];
    expect(attributes).toEqual({ ...ATTRIBUTES, 'data-nonce': nonce });
  });

  it('should render the Sign in with Google button with the attributes it described', async () => {
    const html = await htmlOf(googleLoginMethod.render(contextOf(), ATTRIBUTES));

    expect(html).toBe(
      '<hr/><section aria-label="Sign in with Google">' +
        '<script src="https://accounts.google.com/gsi/client" async=""></script>' +
        '<div id="g_id_onload" data-client_id="google-client-id" data-ux_mode="redirect" ' +
        'data-login_uri="https://op.example.com/login/google" data-nonce="nonce-1" data-login_hint="alice@gmail.com"></div>' +
        '<div class="g_id_signin" data-type="standard"></div></section>',
    );
  });

  // The views option of createApp() / applyOidc() replaces the button (views.tsx of the feature).
  it('should render the button with the googleSignInButton view of the request', async () => {
    const c = contextOf(undefined, {
      views: { googleSignInButton: ({ googleSignIn }: { googleSignIn: typeof ATTRIBUTES }) => <p>{googleSignIn['data-nonce']}</p> },
    });

    expect(await htmlOf(googleLoginMethod.render(c, ATTRIBUTES))).toBe('<p>nonce-1</p>');
  });
});
