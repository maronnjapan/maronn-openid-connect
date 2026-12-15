import type { AuthTransaction } from '@maronn-openid-connect/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { signInBrowser } from '../../../test-support/browser-flows.js';
import { providerDependencies } from '../../../test-support/context.js';
import {
  CSRF_TOKEN,
  TRANSACTION_ID,
  sampleTransaction,
  storeTransaction,
  transactionCookie,
} from '../../../test-support/screens.js';
import { registerClient } from '../../db/memory/clients.js';
import { createEmptyDatabase } from '../../db/memory/database.js';
import { registerUser } from '../../db/memory/users.js';
import { features } from '../../features/enabled.js';
import { prepareLogin, submitLogin } from './pipeline.js';
import type { LoginSubmission } from './screen.js';

/** The dependencies of a provider that has alice and the transaction the browser is in. */
async function setUp(transaction: AuthTransaction = sampleTransaction()) {
  const db = createEmptyDatabase();
  await registerUser(db, { sub: 'alice', password: 'correct-password' });
  await storeTransaction(db, transaction);
  const { deps } = await providerDependencies({ db });
  return { deps, db };
}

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
    username: 'alice',
    password: 'correct-password',
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('prepareLogin', () => {
  // OIDC Core 1.0 §3.1.2.1 / §3.1.2.3
  it('should describe the form for the transaction of the cookie', async () => {
    const db = createEmptyDatabase();
    await storeTransaction(db, sampleTransaction({ loginHint: 'alice' }));
    const { deps } = await providerDependencies({ db });

    expect(await prepareLogin(deps, { cookie: transactionCookie(), urlTransactionIds: ['txn-1'] })).toEqual({
      kind: 'screen',
      transactionId: 'txn-1',
      csrfToken: CSRF_TOKEN,
      loginHint: 'alice',
      client: { clientId: 'client-1' },
      loginMethods: [],
    });
  });

  it('should answer the error page when the browser is in no transaction', async () => {
    const { deps } = await providerDependencies();

    expect(await prepareLogin(deps, { cookie: null, urlTransactionIds: ['txn-1'] })).toMatchObject({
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

      expect(await submitLogin(deps, submission({ password: 'wrong-password', transactionId }))).toEqual({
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
  });

  describe('Wrong credentials', () => {
    it('should show the form again with the attempts left', async () => {
      const { deps } = await setUp();

      expect(await submitLogin(deps, submission({ password: 'wrong-password' }))).toEqual({
        kind: 'invalid_credentials',
        screen: {
          kind: 'screen',
          transactionId: 'txn-1',
          csrfToken: CSRF_TOKEN,
          loginHint: undefined,
          client: { clientId: 'client-1' },
          loginMethods: [],
        },
        remainingAttempts: 4,
      });
    });

    it('should lock the transaction out at the fifth failure', async () => {
      const { deps, db } = await setUp(sampleTransaction({ failedAttempts: 4 }));

      expect(await submitLogin(deps, submission({ password: 'wrong-password' }))).toEqual({ kind: 'locked_out' });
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
});
