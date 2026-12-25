import { describe, expect, it } from 'vitest';
import { providerDependencies } from '../../../test-support/context.js';
import { storeTransaction } from '../../../test-support/extensions.js';
import type { AuthTransaction } from '../../core/index.js';
import { loginMethodInputOf } from '../../endpoints/login/login-method.js';
import type { GoogleLoginConfig } from './config.js';
import { buildGoogleSignIn, googleLoginMethod } from './login-method.js';

const NONCE = /^[A-Za-z0-9_-]{43}$/;

/** The dependencies of a provider with the Google login configuration, and a stored transaction of the login page. */
async function loginPageDependencies(googleLogin?: GoogleLoginConfig) {
  const provider = await providerDependencies({ options: { config: googleLogin ? { googleLogin } : {} } });
  const transaction = await storeTransaction(provider.stores, 'txn-1', { loginHint: 'alice@gmail.com' });
  return { ...provider, transaction };
}

/** What the login page hands to the Google login method for the transaction txn-1. */
function inputOf(transaction: AuthTransaction) {
  return loginMethodInputOf(googleLoginMethod, 'txn-1', transaction, { cookie: null });
}

describe('buildGoogleSignIn', () => {
  it('should build nothing and issue no nonce while config.googleLogin is not set', async () => {
    const { deps, db, transaction } = await loginPageDependencies();

    expect(await buildGoogleSignIn(deps, 'txn-1', transaction)).toBeUndefined();
    expect(db.upstreamLogins.size).toBe(0);
  });

  // GIS redirect mode: the nonce Google echoes in the ID token leads the callback back to this transaction.
  it('should build the redirect-mode attributes with a new nonce bound to the transaction', async () => {
    const { deps, db, transaction } = await loginPageDependencies({ clientId: 'google-client-id', hostedDomain: 'example.com' });

    const attributes = await buildGoogleSignIn(deps, 'txn-1', transaction);

    const nonce = attributes!['data-nonce'];
    expect(attributes).toEqual({
      id: 'g_id_onload',
      'data-client_id': 'google-client-id',
      'data-ux_mode': 'redirect',
      'data-login_uri': 'https://op.example.com/login/google',
      'data-nonce': expect.stringMatching(NONCE),
      // OIDC Core 1.0 §3.1.2.1: login_hint is passed on so Google can preselect the account.
      'data-login_hint': 'alice@gmail.com',
      'data-hd': 'example.com',
    });
    expect([...db.upstreamLogins.entries()]).toEqual([
      [nonce, { provider: 'google', transactionId: 'txn-1', expiresAt: transaction.expiresAt }],
    ]);
  });

  it('should leave data-hd out when several hosted domains are allowed', async () => {
    const { deps, transaction } = await loginPageDependencies({ clientId: 'google-client-id', hostedDomain: ['a.example', 'b.example'] });

    const attributes = await buildGoogleSignIn(deps, 'txn-1', transaction);

    expect(Object.keys(attributes!)).toEqual([
      'id',
      'data-client_id',
      'data-ux_mode',
      'data-login_uri',
      'data-nonce',
      'data-login_hint',
    ]);
  });

  it('should replace the nonce of an earlier rendering of the same transaction', async () => {
    const { deps, db, transaction } = await loginPageDependencies({ clientId: 'google-client-id' });

    await buildGoogleSignIn(deps, 'txn-1', transaction);
    const latest = await buildGoogleSignIn(deps, 'txn-1', transaction);

    expect([...db.upstreamLogins.keys()]).toEqual([latest!['data-nonce']]);
  });
});

describe('googleLoginMethod', () => {
  it('should be the google login method', () => {
    expect(googleLoginMethod.id).toBe('google');
  });

  it('should describe nothing while config.googleLogin is not set', async () => {
    const { deps, transaction } = await loginPageDependencies();

    expect(await googleLoginMethod.describe(deps, await inputOf(transaction))).toBeUndefined();
  });

  // The login page renders these values with googleLoginMethodView (views.tsx); the method itself reads no view.
  it('should describe the GIS attributes of the transaction', async () => {
    const { deps, db, transaction } = await loginPageDependencies({ clientId: 'google-client-id' });

    const display = await googleLoginMethod.describe(deps, await inputOf(transaction));

    const [nonce] = [...db.upstreamLogins.keys()];
    expect(display).toEqual({
      id: 'g_id_onload',
      'data-client_id': 'google-client-id',
      'data-ux_mode': 'redirect',
      'data-login_uri': 'https://op.example.com/login/google',
      'data-nonce': nonce,
      'data-login_hint': 'alice@gmail.com',
    });
  });
});
