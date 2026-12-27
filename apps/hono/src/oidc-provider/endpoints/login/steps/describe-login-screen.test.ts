import { describe, expect, it } from 'vitest';
import { providerDependencies } from '../../../../test-support/context.js';
import { passkeyLogin, totpLogin } from '../../../../test-support/login-methods.js';
import { CSRF_TOKEN, TRANSACTION_ID, sampleTransaction } from '../../../../test-support/screens.js';
import { registerClient } from '../../../db/memory/clients.js';
import type { LoginProgress, LoginTransaction } from '../../../login-progress.js';
import { passwordLogin } from '../password-login.js';
import { describeLoginScreen } from './describe-login-screen.js';

const NONCE = /^[A-Za-z0-9_-]{43}$/;

/** What the session of the browser is read from, for the login methods. */
const REQUEST = { cookie: null };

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

    const screen = await describeLoginScreen(deps, TRANSACTION_ID, sampleTransaction({ loginHint: 'alice' }), REQUEST);

    expect(screen).toEqual({
      kind: 'screen',
      transactionId: 'txn-1',
      csrfToken: CSRF_TOKEN,
      loginHint: 'alice',
      client: { clientId: 'client-1' },
      loginMethods: [{ id: 'password', display: {} }],
    });
  });

  it('should offer only the password login while no other method is configured', async () => {
    const { deps } = await providerDependencies();

    const screen = await describeLoginScreen(deps, TRANSACTION_ID, sampleTransaction(), REQUEST);

    expect(screen).toEqual({
      kind: 'screen',
      transactionId: 'txn-1',
      csrfToken: CSRF_TOKEN,
      loginHint: undefined,
      client: { clientId: 'client-1' },
      loginMethods: [{ id: 'password', display: {} }],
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

    const screen = await describeLoginScreen(deps, TRANSACTION_ID, sampleTransaction(), REQUEST);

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
        REQUEST,
      );

      expect(screen.loginMethods).toEqual([
        { id: 'password', display: {} },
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

      const screen = await describeLoginScreen(deps, TRANSACTION_ID, transaction, REQUEST);
      const google = screen.loginMethods.find(({ id }) => id === 'google');
      const display = google?.display as { 'data-nonce'?: string } | undefined;

      expect([...db.upstreamLogins.entries()]).toEqual([
        [
          display?.['data-nonce'],
          { provider: 'google', transactionId: TRANSACTION_ID, expiresAt: transaction.expiresAt },
        ],
      ]);
    });
  });

  describe('The loginMethods option', () => {
    /** The ids of the methods the login page offers for the transaction. */
    async function offeredFor(transaction: LoginTransaction): Promise<string[]> {
      const { deps } = await providerDependencies({
        options: { loginMethods: [passwordLogin, passkeyLogin([]), totpLogin({ alice: 'secret-of-alice' })] },
      });
      const screen = await describeLoginScreen(deps, TRANSACTION_ID, transaction, REQUEST);
      return screen.loginMethods.map(({ id }) => id);
    }

    // totpLogin() describes nothing before the login has identified the End-User.
    it('should offer the methods in the order of the option, without the ones that describe nothing', async () => {
      expect(await offeredFor(sampleTransaction())).toEqual(['password', 'passkey']);
    });

    it('should offer only the methods the login waits for', async () => {
      const loginProgress: LoginProgress = {
        subject: 'alice',
        completed: [{ method: 'password', amr: ['pwd'], time: 1767225600 }],
        next: ['passkey', 'totp'],
      };

      expect(await offeredFor({ ...sampleTransaction(), loginProgress })).toEqual(['passkey', 'totp']);
    });

    it('should offer no method when the End-User can use none of those the login waits for', async () => {
      const loginProgress: LoginProgress = {
        subject: 'bob',
        completed: [{ method: 'password', amr: ['pwd'], time: 1767225600 }],
        next: ['totp'],
      };

      expect(await offeredFor({ ...sampleTransaction(), loginProgress })).toEqual([]);
    });

    it('should describe what the method shows, with the challenge of the transaction', async () => {
      const { deps } = await providerDependencies({ options: { loginMethods: [passkeyLogin([])] } });

      const screen = await describeLoginScreen(deps, TRANSACTION_ID, sampleTransaction(), REQUEST);

      expect(screen.loginMethods).toEqual([
        { id: 'passkey', display: { challenge: expect.stringMatching(NONCE), rpId: 'op.example.com' } },
      ]);
    });
  });
});
