import type { AuthTransaction } from '@maronn-openid-connect/core';
import { describe, expect, it } from 'vitest';
import { formPost, providerDependencies, requestTo } from '../../../test-support/context.js';
import {
  CSRF_TOKEN,
  TRANSACTION_ID,
  sampleTransaction,
  storeTransaction,
  transactionCookie,
} from '../../../test-support/screens.js';
import { createEmptyDatabase } from '../../db/memory/database.js';
import { registerUser } from '../../db/memory/users.js';
import { prepareLogin, submitLogin } from './pipeline.js';

/**
 * The dependencies of a provider whose stores hold alice and the transaction,
 * and a login POST of the browser that is in the transaction.
 */
async function postSetUp(
  input: { transaction?: AuthTransaction; cookie?: string; headers?: Record<string, string> } = {},
) {
  const db = createEmptyDatabase();
  await registerUser(db, { sub: 'alice', password: 'correct-password' });
  await storeTransaction(db, input.transaction ?? sampleTransaction());
  const { deps } = await providerDependencies({ db });
  const request = formPost('/login?transaction_id=txn-1', {}, { Cookie: input.cookie ?? transactionCookie(), ...input.headers });
  return { deps, db, request };
}

function submission(password = 'correct-password', csrfToken = CSRF_TOKEN) {
  return { transactionId: 'txn-1', csrfToken, username: 'alice', password };
}

describe('prepareLogin', () => {
  // OIDC Core 1.0 §3.1.2.1 / §3.1.2.3
  it('should describe the form for the transaction of the cookie', async () => {
    const db = createEmptyDatabase();
    await storeTransaction(db, sampleTransaction({ loginHint: 'alice' }));
    const { deps } = await providerDependencies({ db });
    const request = requestTo('/login?transaction_id=txn-1', { headers: { Cookie: transactionCookie() } });

    expect(await prepareLogin(deps, request)).toEqual({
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

    expect(await prepareLogin(deps, requestTo('/login?transaction_id=txn-1'))).toMatchObject({ kind: 'error', statusCode: 400 });
  });
});

describe('submitLogin', () => {
  describe('Refusals', () => {
    it('should refuse a cross-site form POST before reading the transaction', async () => {
      const { deps, request } = await postSetUp({ cookie: 'theme=dark', headers: { 'Sec-Fetch-Site': 'cross-site' } });

      expect(await submitLogin(deps, request, submission())).toEqual({
        kind: 'error',
        code: 'cross_origin_request',
        error: 'This form can only be submitted from the authorization server itself.',
        statusCode: 403,
      });
    });

    it('should answer the error page when the browser is in no transaction', async () => {
      const { deps, request } = await postSetUp({ cookie: 'theme=dark' });

      expect(await submitLogin(deps, request, submission())).toMatchObject({ kind: 'error', statusCode: 400 });
    });

    it.each(['', 'another-flow'])('should reject a mismatched hidden transaction ID (%s) without changing the transaction or session', async (transactionId) => {
      const { deps, db, request } = await postSetUp();
      const before = db.transactions.get('auth_txn:' + TRANSACTION_ID);

      expect(await submitLogin(deps, request, { ...submission('wrong-password'), transactionId })).toEqual({
        kind: 'error', code: 'invalid_transaction_binding', error: 'Invalid authorization transaction.', statusCode: 400,
      });
      expect(db.transactions.get('auth_txn:' + TRANSACTION_ID)).toEqual(before);
      expect(db.browserSessions.size).toBe(0);
      expect(db.authSessions.size).toBe(0);
    });

    it('should refuse a csrf_token of another transaction with 403', async () => {
      const { deps, request } = await postSetUp();

      expect(await submitLogin(deps, request, submission('correct-password', 'csrf-of-another-transaction'))).toEqual({
        kind: 'error',
        code: 'invalid_csrf_token',
        error: 'Invalid CSRF token.',
        statusCode: 403,
      });
    });
  });

  describe('Wrong credentials', () => {
    it('should show the form again with the attempts left', async () => {
      const { deps, request } = await postSetUp();

      expect(await submitLogin(deps, request, submission('wrong-password'))).toEqual({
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
      const { deps, db, request } = await postSetUp({ transaction: sampleTransaction({ failedAttempts: 4 }) });

      expect(await submitLogin(deps, request, submission('wrong-password'))).toEqual({ kind: 'locked_out' });
      expect(db.transactions.has('auth_txn:' + TRANSACTION_ID)).toBe(false);
    });
  });

  describe('Authenticated', () => {
    // OIDC Core 1.0 §3.1.2.3: the OP session is established and handed to the consent step.
    it('should establish the OP session and hand the subject to the consent step', async () => {
      const { deps, db, request } = await postSetUp();

      const outcome = await submitLogin(deps, request, submission());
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
      const { deps, db, request } = await postSetUp({
        transaction: sampleTransaction({ prompt: 'login' }),
        cookie: `session_id=old-session; ${transactionCookie()}`,
      });
      db.browserSessions.set('old-session', { subject: 'bob', authTime: 1700000000 });

      await submitLogin(deps, request, submission());

      expect(db.browserSessions.has('old-session')).toBe(false);
      expect([...db.browserSessions.values()]).toMatchObject([{ subject: 'alice' }]);
    });
  });
});
