import { describe, expect, it } from 'vitest';
import { providerDependencies } from '../../../../test-support/context.js';
import { CSRF_TOKEN, TRANSACTION_ID, sampleTransaction } from '../../../../test-support/screens.js';
import { registerClient } from '../../../db/memory/clients.js';
import { describeLoginScreen } from './describe-login-screen.js';

const NONCE = /^[A-Za-z0-9_-]{43}$/;

/** The dependencies of a provider whose config.googleLogin is set. */
function googleLoginDependencies() {
  return providerDependencies({
    options: { config: { issuer: 'https://op.example.com', googleLogin: { clientId: 'google-client-id' } } },
  });
}

describe('describeLoginScreen', () => {
  // OIDC Core 1.0 §3.1.2.1: login_hint pre-fills the form.
  it('should describe the csrf_token and the login_hint of the transaction', async () => {
    const { deps } = await providerDependencies();

    const screen = await describeLoginScreen(deps, TRANSACTION_ID, sampleTransaction({ loginHint: 'alice' }));

    expect(screen).toEqual({
      kind: 'screen',
      transactionId: 'txn-1',
      csrfToken: CSRF_TOKEN,
      loginHint: 'alice',
      client: { clientId: 'client-1' },
      loginMethods: [],
    });
  });

  it('should offer no other login method while none is configured', async () => {
    const { deps } = await providerDependencies();

    const screen = await describeLoginScreen(deps, TRANSACTION_ID, sampleTransaction());

    expect(screen).toEqual({
      kind: 'screen',
      transactionId: 'txn-1',
      csrfToken: CSRF_TOKEN,
      loginHint: undefined,
      client: { clientId: 'client-1' },
      loginMethods: [],
    });
  });

  // OIDC Dynamic Client Registration 1.0 §2: the OP SHOULD display the client's name, logo and policies.
  it('should describe the name, logo and policies of the registered client', async () => {
    const { deps, db } = await providerDependencies();
    await registerClient(db, {
      clientId: 'client-1',
      redirectUris: ['https://rp.example.com/callback'],
      clientName: 'Example RP',
      logoUri: 'https://rp.example.com/logo.png',
      policyUri: 'https://rp.example.com/privacy',
      tosUri: 'https://openid.net/terms',
      clientUri: 'http://rp.example.com/',
    });

    const screen = await describeLoginScreen(deps, TRANSACTION_ID, sampleTransaction());

    // client_uri is http, so it is not shown (client-display.ts).
    expect(screen.client).toEqual({
      clientId: 'client-1',
      name: 'Example RP',
      logoUri: 'https://rp.example.com/logo.png',
      policyUri: 'https://rp.example.com/privacy',
      tosUri: 'https://openid.net/terms',
    });
  });

  describe('Login methods of the features', () => {
    // The screen carries the values of the method; the page renders them (loginMethodViews).
    it('should describe the Sign in with Google button once config.googleLogin is set', async () => {
      const { deps } = await googleLoginDependencies();

      const screen = await describeLoginScreen(
        deps,
        TRANSACTION_ID,
        sampleTransaction({ loginHint: 'alice@example.com' }),
      );

      expect(screen.loginMethods).toEqual([
        {
          id: 'google',
          display: {
            id: 'g_id_onload',
            'data-client_id': 'google-client-id',
            'data-ux_mode': 'redirect',
            'data-login_uri': 'https://op.example.com/login/google',
            'data-nonce': expect.stringMatching(NONCE),
            'data-login_hint': 'alice@example.com',
          },
        },
      ]);
    });

    it('should bind the nonce of the Google button to the transaction', async () => {
      const { deps, db } = await googleLoginDependencies();
      const transaction = sampleTransaction();

      const screen = await describeLoginScreen(deps, TRANSACTION_ID, transaction);
      const display = screen.loginMethods[0]?.display as { 'data-nonce'?: string } | undefined;

      expect([...db.upstreamLogins.entries()]).toEqual([
        [
          display?.['data-nonce'],
          { provider: 'google', transactionId: TRANSACTION_ID, expiresAt: transaction.expiresAt },
        ],
      ]);
    });
  });
});
