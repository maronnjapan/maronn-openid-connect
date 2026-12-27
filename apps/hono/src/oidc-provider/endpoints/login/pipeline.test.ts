import { afterEach, describe, expect, it, vi } from 'vitest';
import { signInBrowser } from '../../../test-support/browser-flows.js';
import { providerDependencies } from '../../../test-support/context.js';
import {
  createAuthenticator,
  emailCodeLogin,
  passkeyLogin,
  totpCode,
  totpLogin,
} from '../../../test-support/login-methods.js';
import {
  CSRF_TOKEN,
  TRANSACTION_ID,
  sampleTransaction,
  storeTransaction,
  transactionCookie,
} from '../../../test-support/screens.js';
import type { OidcProviderOptions } from '../../app.js';
import { buildClearedTransactionCookie } from '../../cookies.js';
import { registerClient } from '../../db/memory/clients.js';
import { createEmptyDatabase } from '../../db/memory/database.js';
import { registerUser } from '../../db/memory/users.js';
import { features } from '../../features/enabled.js';
import type { LoginPolicy } from '../../login-policy.js';
import type { LoginTransaction } from '../../login-progress.js';
import { passwordLogin } from './password-login.js';
import { prepareLogin, submitLogin } from './pipeline.js';
import type { LoginOutcome, LoginPreparation, LoginScreen, LoginSubmission } from './screen.js';

/** The dependencies of a provider that has alice and the transaction the browser is in. */
async function setUp(
  transaction: LoginTransaction = sampleTransaction(),
  options: Partial<OidcProviderOptions> = {},
) {
  const db = createEmptyDatabase();
  await registerUser(db, { sub: 'alice', password: 'correct-password' });
  await storeTransaction(db, transaction);
  const { deps } = await providerDependencies({ db, options });
  return { deps, db };
}

/** What the browser sends to open the login page of the transaction. */
const LOGIN_REQUEST = {
  cookie: transactionCookie(),
  urlTransactionIds: ['txn-1'],
  request: { cookie: transactionCookie() },
};

/**
 * What the login form submits from the browser that is in the transaction:
 * the transaction cookie, the transaction ID in the URL and in the hidden
 * field, and neither Origin nor Sec-Fetch-Site.
 */
function submission(overrides: Partial<LoginSubmission> = {}): LoginSubmission {
  return {
    cookie: transactionCookie(),
    urlTransactionIds: ['txn-1'],
    origin: null,
    secFetchSite: null,
    transactionId: 'txn-1',
    csrfToken: CSRF_TOKEN,
    loginMethod: 'password',
    form: { username: 'alice', password: 'correct-password' },
    request: { cookie: transactionCookie() },
    ...overrides,
  };
}

/** The password form with a password that is not alice's. */
const WRONG_PASSWORD = { form: { username: 'alice', password: 'wrong-password' } };

afterEach(() => {
  vi.restoreAllMocks();
});

describe('prepareLogin', () => {
  // OIDC Core 1.0 §3.1.2.1 / §3.1.2.3
  it('should describe the form for the transaction of the cookie', async () => {
    const db = createEmptyDatabase();
    await storeTransaction(db, sampleTransaction({ loginHint: 'alice' }));
    const { deps } = await providerDependencies({ db });

    expect(await prepareLogin(deps, LOGIN_REQUEST)).toEqual({
      kind: 'screen',
      transactionId: 'txn-1',
      csrfToken: CSRF_TOKEN,
      loginHint: 'alice',
      client: { clientId: 'client-1' },
      loginMethods: [{ id: 'password', display: {} }],
    });
  });

  it('should answer the error page when the browser is in no transaction', async () => {
    const { deps } = await providerDependencies();

    expect(await prepareLogin(deps, { ...LOGIN_REQUEST, cookie: null })).toMatchObject({
      kind: 'error',
      statusCode: 400,
    });
  });
});

describe('submitLogin', () => {
  describe('Refusals', () => {
    it('should refuse a cross-site form POST before reading the transaction', async () => {
      const { deps } = await setUp();

      expect(await submitLogin(deps, submission({ cookie: 'theme=dark', secFetchSite: 'cross-site' }))).toEqual({
        kind: 'error',
        error: 'This form can only be submitted from the authorization server itself.',
        statusCode: 403,
      });
    });

    it('should answer the error page when the browser is in no transaction', async () => {
      const { deps } = await setUp();

      expect(await submitLogin(deps, submission({ cookie: 'theme=dark' }))).toMatchObject({
        kind: 'error',
        statusCode: 400,
      });
    });

    it.each(['', 'another-flow'])('should reject a mismatched hidden transaction ID (%s) without changing the transaction or session', async (transactionId) => {
      const { deps, db } = await setUp();
      const before = db.transactions.get('auth_txn:' + TRANSACTION_ID);

      expect(await submitLogin(deps, submission({ ...WRONG_PASSWORD, transactionId }))).toEqual({
        kind: 'error', error: 'Invalid authorization transaction.', statusCode: 400,
      });
      expect(db.transactions.get('auth_txn:' + TRANSACTION_ID)).toEqual(before);
      expect(db.browserSessions.size).toBe(0);
      expect(db.authSessions.size).toBe(0);
    });

    it('should refuse a csrf_token of another transaction with 403', async () => {
      const { deps } = await setUp();

      expect(await submitLogin(deps, submission({ csrfToken: 'csrf-of-another-transaction' }))).toEqual({
        kind: 'error',
        error: 'Invalid CSRF token.',
        statusCode: 403,
      });
    });

    // OIDC Core 1.0 §3.1.2.3 / RFC 6749 §10.12: the forms of every login method are protected against CSRF.
    it.each([
      ['a cross-site POST', { secFetchSite: 'cross-site' }, 403],
      ['the transaction_id of another flow', { transactionId: 'another-flow' }, 400],
      ['the csrf_token of another transaction', { csrfToken: 'csrf-of-another-transaction' }, 403],
    ])('should refuse %s before handing the form to the login method', async (_case, overrides, statusCode) => {
      const authenticate = vi.fn(async () => ({ kind: 'authenticated' as const, subject: 'alice' }));
      const method = { id: 'any-method', describe: async () => ({}), authenticate };
      const { deps } = await setUp(undefined, { loginMethods: [method] });
      const form = { loginMethod: 'any-method', form: { answer: 'right' } };

      const refused = await submitLogin(deps, submission({ ...form, ...overrides }));
      const callsWhenRefused = authenticate.mock.calls.length;
      const accepted = await submitLogin(deps, submission(form));

      expect(refused).toMatchObject({ kind: 'error', statusCode });
      expect(callsWhenRefused).toBe(0);
      expect(accepted).toMatchObject({ kind: 'authenticated' });
    });
  });

  describe('Wrong credentials', () => {
    it('should show the form again with the attempts left', async () => {
      const { deps } = await setUp();

      expect(await submitLogin(deps, submission(WRONG_PASSWORD))).toEqual({
        kind: 'invalid_credentials',
        screen: {
          kind: 'screen',
          transactionId: 'txn-1',
          csrfToken: CSRF_TOKEN,
          loginHint: undefined,
          client: { clientId: 'client-1' },
          loginMethods: [{ id: 'password', display: {} }],
        },
        remainingAttempts: 4,
      });
    });

    it('should lock the transaction out at the fifth failure', async () => {
      const { deps, db } = await setUp(sampleTransaction({ failedAttempts: 4 }));

      expect(await submitLogin(deps, submission(WRONG_PASSWORD))).toEqual({ kind: 'locked_out' });
      expect(db.transactions.has('auth_txn:' + TRANSACTION_ID)).toBe(false);
    });
  });

  describe('Authenticated', () => {
    // OIDC Core 1.0 §3.1.2.3: the OP session is established and handed to the consent step.
    it('should establish the OP session and hand the subject to the consent step', async () => {
      const { deps, db } = await setUp();

      const outcome = await submitLogin(deps, submission());
      const [sessionId = ''] = [...db.browserSessions.keys()];

      expect(outcome).toEqual({
        kind: 'authenticated',
        transactionId: 'txn-1',
        cookies: [`session_id=${sessionId}; HttpOnly; Secure; SameSite=Lax; Path=/`],
      });
      expect(db.browserSessions.get(sessionId)).toMatchObject({ subject: 'alice' });
      expect(db.authSessions.get(TRANSACTION_ID)).toMatchObject({ subject: 'alice', sessionId });
    });

    // OIDC Core 1.0 §3.1.2.1: prompt=login replaces the existing session.
    it('should discard the existing browser session for prompt=login', async () => {
      const { deps, db } = await setUp(sampleTransaction({ prompt: 'login' }));
      db.browserSessions.set('old-session', { subject: 'bob', authTime: 1700000000 });

      await submitLogin(deps, submission({ cookie: `session_id=old-session; ${transactionCookie()}` }));

      expect(db.browserSessions.has('old-session')).toBe(false);
      expect([...db.browserSessions.values()]).toMatchObject([{ subject: 'alice' }]);
    });

    // OIDC Core 1.0 §3.1.2.1 / Back-Channel Logout 1.0 §2.3 / Front-Channel Logout 1.0 §3: prompt=login and
    // select_account ask the End-User to authenticate again, not to log out. Only the end session endpoint hands the
    // session it ended to the session.ended hooks (endBrowserSession()); a login that replaces it tells no client.
    it.each(['login', 'select_account'])('should call no session.ended hook and notify no client of the browser session prompt=%s discards', async (prompt) => {
      const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(null, { status: 200 }));
      const db = createEmptyDatabase();
      await registerUser(db, { sub: 'alice', password: 'correct-password' });
      await registerClient(db, {
        clientId: 'rp-client',
        redirectUris: ['https://rp.example.com/callback'],
        backchannelLogoutUri: 'https://rp.example.com/bc',
      });
      await storeTransaction(db, sampleTransaction({ prompt }));
      const { deps, stores } = await providerDependencies({ db, options: { outboundFetch: fetch } });
      const previous = await signInBrowser(stores, 'alice');
      await stores.browserSessionStore.addClient(previous.sessionId, 'rp-client');
      const endedHooks = features.flatMap((feature) => (feature.session?.ended ? [vi.spyOn(feature.session, 'ended')] : []));

      const outcome = await submitLogin(deps, submission({ cookie: `${previous.cookie}; ${transactionCookie()}` }));
      const [sessionId = ''] = [...db.browserSessions.keys()];

      expect(endedHooks.length).toBeGreaterThan(0);
      expect(endedHooks.filter((hook) => hook.mock.calls.length > 0)).toEqual([]);
      expect(fetch).not.toHaveBeenCalled();
      expect(outcome).toEqual({
        kind: 'authenticated',
        transactionId: 'txn-1',
        cookies: [`session_id=${sessionId}; HttpOnly; Secure; SameSite=Lax; Path=/`],
      });
      expect(sessionId).not.toBe(previous.sessionId);
      expect(await stores.browserSessionStore.get(previous.sessionId)).toBeUndefined();
      expect(await stores.browserSessionStore.listClients(previous.sessionId)).toEqual([]);
    });
  });

  // A screen of the OP (/device, /ciba) asked for the login, so there is no client to consent to and no code to issue.
  it('should go back to the screen that asked for the login, without a consent step', async () => {
    const { deps, db } = await setUp({ ...sampleTransaction(), returnTo: '/ciba' });

    const outcome = await submitLogin(deps, submission());
    const [sessionId = ''] = [...db.browserSessions.keys()];

    expect(outcome).toEqual({
      kind: 'returned',
      location: 'https://op.example.com/ciba',
      cookies: [
        `session_id=${sessionId}; HttpOnly; Secure; SameSite=Lax; Path=/`,
        buildClearedTransactionCookie(),
      ],
    });
    expect(db.browserSessions.get(sessionId)).toMatchObject({ subject: 'alice', loginMethods: [{ method: 'password' }] });
    expect([db.authSessions.size, db.transactions.size]).toEqual([0, 0]);
  });

  // OIDC Core 1.0 §3.1.2.3: how the End-User is authenticated is up to the authorization server.
  describe('Login with several methods', () => {
    const secret = 'secret-of-alice';

    /** Sign in with a password, then with a TOTP code. */
    const passwordThenTotp: LoginPolicy = ({ completed }) =>
      completed.some(({ method }) => method === 'totp') ? { complete: true } : { next: ['totp'] };

    /** A provider with a password and a TOTP login that asks for both. */
    function setUpTwoMethods(transaction?: LoginTransaction, options: Partial<OidcProviderOptions> = {}) {
      return setUp(transaction, {
        loginMethods: [passwordLogin, totpLogin({ alice: secret })],
        loginPolicy: passwordThenTotp,
        ...options,
      });
    }

    /** The TOTP form with a code. */
    function totpForm(code: string): Partial<LoginSubmission> {
      return { loginMethod: 'totp', form: { code } };
    }

    /** The ids of the login methods a screen offers. */
    function offeredBy(outcome: LoginPreparation | LoginOutcome): string[] {
      const screen = 'screen' in outcome ? outcome.screen : (outcome as LoginScreen);
      return screen.loginMethods.map(({ id }) => id);
    }

    it('should ask for the next method without an OP session and offer only that method', async () => {
      const { deps, db } = await setUpTwoMethods();

      const offeredBefore = offeredBy(await prepareLogin(deps, LOGIN_REQUEST));
      const outcome = await submitLogin(deps, submission());

      expect(offeredBefore).toEqual(['password']);
      expect(outcome).toEqual({ kind: 'continue', transactionId: 'txn-1' });
      expect(db.browserSessions.size).toBe(0);
      expect(db.authSessions.size).toBe(0);
      expect(offeredBy(await prepareLogin(deps, LOGIN_REQUEST))).toEqual(['totp']);
    });

    it('should establish the OP session with every method once the last one is completed', async () => {
      const { deps, db } = await setUpTwoMethods();

      await submitLogin(deps, submission());
      const outcome = await submitLogin(deps, submission(totpForm(totpCode(secret))));
      const [sessionId = ''] = [...db.browserSessions.keys()];

      expect(outcome).toEqual({
        kind: 'authenticated',
        transactionId: 'txn-1',
        cookies: [`session_id=${sessionId}; HttpOnly; Secure; SameSite=Lax; Path=/`],
      });
      expect(db.browserSessions.get(sessionId)).toMatchObject({
        subject: 'alice',
        loginMethods: [
          { method: 'password', amr: ['pwd'] },
          { method: 'totp', amr: ['otp'] },
        ],
      });
      expect(db.authSessions.get(TRANSACTION_ID)).toMatchObject({ subject: 'alice', sessionId });
    });

    it('should show the form of the second method again after a wrong code', async () => {
      const { deps } = await setUpTwoMethods();

      await submitLogin(deps, submission());
      const outcome = await submitLogin(deps, submission(totpForm('wrong')));

      expect(outcome).toMatchObject({ kind: 'invalid_credentials', remainingAttempts: 4 });
      expect(offeredBy(outcome)).toEqual(['totp']);
    });

    // OIDC Core 1.0 §3.1.2.3 leaves the limit to the OP: maxLoginAttempts (config.ts) counts every method of the login.
    it('should count the failures of all methods together and lock the transaction out at the fifth', async () => {
      const { deps, db } = await setUpTwoMethods();
      const outcomes: LoginOutcome[] = [];

      outcomes.push(await submitLogin(deps, submission(WRONG_PASSWORD)));
      outcomes.push(await submitLogin(deps, submission(WRONG_PASSWORD)));
      outcomes.push(await submitLogin(deps, submission()));
      outcomes.push(await submitLogin(deps, submission(totpForm('wrong'))));
      outcomes.push(await submitLogin(deps, submission(totpForm('wrong'))));
      outcomes.push(await submitLogin(deps, submission(totpForm('wrong'))));

      expect(outcomes.map((outcome) => ('remainingAttempts' in outcome ? outcome.remainingAttempts : outcome.kind))).toEqual([
        4,
        3,
        'continue',
        2,
        1,
        'locked_out',
      ]);
      expect(db.transactions.has('auth_txn:' + TRANSACTION_ID)).toBe(false);
      expect(db.browserSessions.size).toBe(0);
    });

    // The first method cannot be answered twice, and the second cannot be answered first.
    it.each([
      ['the second method before the first', [totpForm('000000')], ['password']],
      ['the first method again instead of the second', [{}, WRONG_PASSWORD], ['totp']],
      ['a method the provider does not have', [{ loginMethod: 'passkey' }], ['password']],
    ])('should go back to the login page without counting a failure for %s', async (_name, submissions, offered) => {
      const { deps, db } = await setUpTwoMethods();

      const outcomes: LoginOutcome[] = [];
      for (const overrides of submissions) outcomes.push(await submitLogin(deps, submission(overrides)));

      expect(outcomes.at(-1)).toEqual({ kind: 'continue', transactionId: 'txn-1' });
      expect(db.transactions.get('auth_txn:' + TRANSACTION_ID)?.value).toMatchObject({ failedAttempts: 0 });
      expect(offeredBy(await prepareLogin(deps, LOGIN_REQUEST))).toEqual(offered);
    });

    // Without this check, mallory's password and alice's code would sign the browser in as one of them.
    it('should refuse a second method that identifies another End-User', async () => {
      const alice = await createAuthenticator('alice', 'https://op.example.com');
      const mallory = await createAuthenticator('mallory', 'https://op.example.com');
      const { deps, db } = await setUp(undefined, {
        loginMethods: [passwordLogin, passkeyLogin([alice.passkey, mallory.passkey])],
        loginPolicy: ({ completed }) => (completed.length === 2 ? { complete: true } : { next: ['passkey'] }),
      });

      await submitLogin(deps, submission());
      const screen = (await prepareLogin(deps, LOGIN_REQUEST)) as LoginScreen;
      const { challenge } = screen.loginMethods[0]!.display as { challenge: string };
      const outcome = await submitLogin(
        deps,
        submission({ loginMethod: 'passkey', form: { credential: await mallory.sign(challenge) } }),
      );

      expect(outcome).toEqual({
        kind: 'error',
        error: 'This login method belongs to another account. Start again from the application.',
        statusCode: 403,
      });
      expect(db.browserSessions.size).toBe(0);
    });

    // The browser went back to the login page after the login: the methods completed before do not carry over.
    it('should ask for every method again when the login page is submitted after the login', async () => {
      const { deps, db } = await setUpTwoMethods({
        ...sampleTransaction(),
        loginMethods: [
          { method: 'password', amr: ['pwd'], time: 1700000000 },
          { method: 'totp', amr: ['otp'], time: 1700000000 },
        ],
      });

      const offered = offeredBy(await prepareLogin(deps, LOGIN_REQUEST));
      const outcome = await submitLogin(deps, submission());

      expect(offered).toEqual(['password']);
      expect(outcome).toEqual({ kind: 'continue', transactionId: 'txn-1' });
      expect(db.browserSessions.size).toBe(0);
    });

    // OIDC Core 1.0 §3.1.2.1: the session is replaced only by the completed fresh login.
    it('should keep the existing browser session of prompt=login until the last method is completed', async () => {
      const { deps, db } = await setUpTwoMethods(sampleTransaction({ prompt: 'login' }));
      db.browserSessions.set('old-session', { subject: 'alice', authTime: 1700000000 });
      const cookie = `session_id=old-session; ${transactionCookie()}`;

      await submitLogin(deps, submission({ cookie }));
      const keptAfterTheFirst = db.browserSessions.has('old-session');
      await submitLogin(deps, submission({ cookie, ...totpForm(totpCode(secret)) }));

      expect(keptAfterTheFirst).toBe(true);
      expect(db.browserSessions.has('old-session')).toBe(false);
      expect(db.browserSessions.size).toBe(1);
    });
  });

  describe('Login methods other than the password', () => {
    // WebAuthn Level 2 §13.4.3: a challenge is random and used once.
    it('should sign the End-User in with a passkey that signed the challenge of the login page', async () => {
      const alice = await createAuthenticator('alice', 'https://op.example.com');
      const { deps, db } = await setUp(undefined, { loginMethods: [passkeyLogin([alice.passkey])] });

      const screen = (await prepareLogin(deps, LOGIN_REQUEST)) as LoginScreen;
      const { challenge } = screen.loginMethods[0]!.display as { challenge: string };
      const credential = await alice.sign(challenge);
      const outcome = await submitLogin(deps, submission({ loginMethod: 'passkey', form: { credential } }));

      expect(outcome).toMatchObject({ kind: 'authenticated', transactionId: 'txn-1' });
      expect([...db.browserSessions.values()]).toMatchObject([{ subject: 'alice' }]);
    });

    it('should not accept a signature a second time, nor one of a page shown before a failure', async () => {
      const alice = await createAuthenticator('alice', 'https://op.example.com');
      const { deps } = await setUp(undefined, { loginMethods: [passkeyLogin([alice.passkey])] });
      const screen = (await prepareLogin(deps, LOGIN_REQUEST)) as LoginScreen;
      const { challenge } = screen.loginMethods[0]!.display as { challenge: string };
      const passkeyForm = { loginMethod: 'passkey', form: { credential: await alice.sign(challenge) } };

      const first = await submitLogin(deps, submission(passkeyForm));
      const second = await submitLogin(deps, submission(passkeyForm));

      expect(first).toMatchObject({ kind: 'authenticated' });
      expect(second).toMatchObject({ kind: 'invalid_credentials', remainingAttempts: 4 });
      const next = (second as Extract<LoginOutcome, { kind: 'invalid_credentials' }>).screen.loginMethods[0]!.display;
      expect((next as { challenge: string }).challenge).not.toBe(challenge);
    });

    it('should sign the End-User in with a code sent by mail between two submissions', async () => {
      const sent: Array<{ email: string; code: string }> = [];
      const { deps, db } = await setUp(undefined, {
        loginMethods: [emailCodeLogin({ 'alice@example.com': 'alice' }, sent)],
      });

      const first = await submitLogin(
        deps,
        submission({ loginMethod: 'email-code', form: { email: 'alice@example.com' } }),
      );
      const screen = (await prepareLogin(deps, LOGIN_REQUEST)) as LoginScreen;
      const second = await submitLogin(
        deps,
        submission({ loginMethod: 'email-code', form: { code: sent[0]!.code } }),
      );

      expect(first).toEqual({ kind: 'continue', transactionId: 'txn-1' });
      expect(screen.loginMethods).toEqual([{ id: 'email-code', display: { sentTo: 'alice@example.com' } }]);
      expect(second).toMatchObject({ kind: 'authenticated', transactionId: 'txn-1' });
      expect(sent).toHaveLength(1);
      expect([...db.browserSessions.values()]).toMatchObject([{ subject: 'alice' }]);
    });
  });
});
