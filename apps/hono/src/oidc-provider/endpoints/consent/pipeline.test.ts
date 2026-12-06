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
import { createProviderStores } from '../../db/memory/stores.js';
import { prepareConsent, submitConsent } from './pipeline.js';

const CLEARED_TRANSACTION_COOKIE = '__Host-oidc_txn=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0';

/**
 * The dependencies of a provider whose stores hold the transaction, with alice
 * signed in for it unless loggedIn is false, and a consent POST of the
 * browser that is in the transaction.
 */
async function postSetUp(
  input: { cookie?: string; headers?: Record<string, string>; loggedIn?: boolean; transaction?: AuthTransaction } = {},
) {
  const db = createEmptyDatabase();
  await storeTransaction(db, input.transaction);
  if (input.loggedIn !== false) {
    await createProviderStores(db).authSessionStore.set(TRANSACTION_ID, {
      subject: 'alice',
      authTime: 1700000000,
      sessionId: 'sid-1',
    });
  }
  const { deps } = await providerDependencies({ db });
  const request = formPost('/consent?transaction_id=txn-1', {}, { Cookie: input.cookie ?? transactionCookie(), ...input.headers });
  return { deps, db, request };
}

describe('prepareConsent', () => {
  it('should describe the form for the transaction of the cookie', async () => {
    const db = createEmptyDatabase();
    await storeTransaction(db);
    const { deps } = await providerDependencies({ db });
    const request = requestTo('/consent?transaction_id=txn-1', { headers: { Cookie: transactionCookie() } });

    expect(await prepareConsent(deps, request)).toEqual({
      kind: 'screen',
      transactionId: 'txn-1',
      csrfToken: CSRF_TOKEN,
      scopes: ['openid', 'profile'],
      client: { clientId: 'client-1' },
    });
  });

  it('should answer the error page when the browser is in no transaction', async () => {
    const { deps } = await providerDependencies();

    expect(await prepareConsent(deps, requestTo('/consent?transaction_id=txn-1'))).toMatchObject({
      kind: 'error',
      code: 'invalid_transaction_binding',
      statusCode: 400,
    });
  });
});

describe('submitConsent', () => {
  describe('Refusals', () => {
    it('should refuse a decision posted from a sibling subdomain with 403', async () => {
      const { deps, db, request } = await postSetUp({ headers: { 'Sec-Fetch-Site': 'same-site' } });

      expect(await submitConsent(deps, request, { transactionId: 'txn-1', csrfToken: CSRF_TOKEN, action: 'approve' })).toMatchObject({
        kind: 'error',
        code: 'cross_origin_request',
        statusCode: 403,
      });
      expect(db.codes.size).toBe(0);
    });

    it.each(['', 'another-flow'])('should reject a mismatched hidden transaction ID (%s) without issuing a code or consuming the transaction', async (transactionId) => {
      const { deps, db, request } = await postSetUp();
      const before = db.transactions.get('auth_txn:' + TRANSACTION_ID);

      expect(await submitConsent(deps, request, { transactionId, csrfToken: CSRF_TOKEN, action: 'approve' })).toEqual({
        kind: 'error', code: 'invalid_transaction_binding', error: 'Invalid authorization transaction.', statusCode: 400,
      });
      expect(db.transactions.get('auth_txn:' + TRANSACTION_ID)).toEqual(before);
      expect(db.codes.size).toBe(0);
    });

    it('should refuse a csrf_token of another transaction with 403', async () => {
      const { deps, request } = await postSetUp();

      expect(await submitConsent(deps, request, { transactionId: 'txn-1', csrfToken: 'csrf-of-another-transaction', action: 'approve' })).toEqual({
        kind: 'error',
        code: 'invalid_csrf_token',
        error: 'Invalid CSRF token.',
        statusCode: 403,
      });
    });

    // OIDC Core 1.0 §3.1.2.4: no decision is not a denial and never an approval.
    it('should answer invalid_decision for an unknown action and keep the transaction', async () => {
      const { deps, db, request } = await postSetUp();

      expect(await submitConsent(deps, request, { transactionId: 'txn-1', csrfToken: CSRF_TOKEN, action: 'maybe' })).toEqual({ kind: 'invalid_decision' });
      expect(db.transactions.has('auth_txn:' + TRANSACTION_ID)).toBe(true);
    });

    it('should answer session_missing when no End-User signed in for the transaction', async () => {
      const { deps, db, request } = await postSetUp({ loggedIn: false });

      expect(await submitConsent(deps, request, { transactionId: 'txn-1', csrfToken: CSRF_TOKEN, action: 'approve' })).toEqual({
        kind: 'session_missing',
      });
      expect(db.codes.size).toBe(0);
    });
  });

  // OIDC Core 1.0 §3.1.2.6
  it('should answer access_denied to the client when the End-User denies', async () => {
    const { deps, db, request } = await postSetUp();

    expect(await submitConsent(deps, request, { transactionId: 'txn-1', csrfToken: CSRF_TOKEN, action: 'deny' })).toEqual({
      kind: 'authorization_response',
      response: { method: 'redirect', location: 'https://rp.example.com/callback?error=access_denied&state=state-1&iss=https%3A%2F%2Fop.example.com' },
      cookies: [CLEARED_TRANSACTION_COOKIE],
    });
    expect(db.transactions.has('auth_txn:' + TRANSACTION_ID)).toBe(false);
  });

  // OIDC Core 1.0 §3.1.2.5 / RFC 9207 §2
  it('should issue a code, record the consent and answer the client when the End-User approves', async () => {
    const { deps, db, request } = await postSetUp();

    const outcome = await submitConsent(deps, request, { transactionId: 'txn-1', csrfToken: CSRF_TOKEN, action: 'approve' });
    const [code = ''] = [...db.codes.keys()];

    expect(outcome).toEqual({
      kind: 'authorization_response',
      response: { method: 'redirect', location: `https://rp.example.com/callback?code=${code}&state=state-1&iss=https%3A%2F%2Fop.example.com` },
      cookies: [CLEARED_TRANSACTION_COOKIE],
    });
    expect(db.codes.get(code)).toMatchObject({ subject: 'alice', sessionId: 'sid-1', scope: ['openid', 'profile'] });
    expect(await createProviderStores(db).consentStore.hasConsent('alice', 'client-1', ['openid', 'profile'])).toBe(
      true,
    );
    expect(db.authSessions.has(TRANSACTION_ID)).toBe(false);
  });

  // OIDC Core 1.0 §3.2: /authorize stored the fragment response mode for a
  // request of the Implicit Flow.
  describe('Implicit Flow', () => {
    const implicitTransaction = sampleTransaction({
      responseType: 'id_token token',
      nonce: 'nonce-1',
      responseMode: 'fragment',
    } as Partial<AuthTransaction>);

    // OIDC Core 1.0 §3.2.2.5 / RFC 9207 §2: the tokens in place of a code.
    it('should issue the tokens, record the consent and answer in the fragment when the End-User approves', async () => {
      const { deps, db, request } = await postSetUp({ transaction: implicitTransaction });

      const outcome = await submitConsent(deps, request, { transactionId: 'txn-1', csrfToken: CSRF_TOKEN, action: 'approve' });
      const [accessToken = ''] = [...db.accessTokens.keys()];

      expect(outcome).toEqual({
        kind: 'authorization_response',
        response: {
          method: 'redirect',
          location: expect.stringMatching(
            new RegExp(
              `^https://rp\\.example\\.com/callback#access_token=${accessToken}&token_type=Bearer&expires_in=3600&scope=openid\\+profile&id_token=[^&]+&state=state-1&iss=https%3A%2F%2Fop\\.example\\.com$`,
            ),
          ),
        },
        cookies: [CLEARED_TRANSACTION_COOKIE],
      });
      expect(db.codes.size).toBe(0);
      expect(await createProviderStores(db).consentStore.hasConsent('alice', 'client-1', ['openid', 'profile'])).toBe(
        true,
      );
      expect(db.authSessions.has(TRANSACTION_ID)).toBe(false);
    });

    // OIDC Core 1.0 §3.2.2.6: the error goes back in the fragment.
    it('should answer access_denied in the fragment when the End-User denies', async () => {
      const { deps, db, request } = await postSetUp({ transaction: implicitTransaction });

      expect(await submitConsent(deps, request, { transactionId: 'txn-1', csrfToken: CSRF_TOKEN, action: 'deny' })).toEqual({
        kind: 'authorization_response',
        response: { method: 'redirect', location: 'https://rp.example.com/callback#error=access_denied&state=state-1&iss=https%3A%2F%2Fop.example.com' },
        cookies: [CLEARED_TRANSACTION_COOKIE],
      });
      expect(db.accessTokens.size).toBe(0);
    });
  });

  // OIDC Core 1.0 §3.3: /authorize stored the fragment response mode for a
  // request of the Hybrid Flow.
  describe('Hybrid Flow', () => {
    const hybridTransaction = sampleTransaction({
      responseType: 'code id_token token',
      nonce: 'nonce-1',
      codeChallenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
      codeChallengeMethod: 'S256',
      responseMode: 'fragment',
    } as Partial<AuthTransaction>);

    // OIDC Core 1.0 §3.3.2.5 / RFC 9207 §2: the code with the tokens.
    it('should issue the code and the tokens, record the consent and answer in the fragment when the End-User approves', async () => {
      const { deps, db, request } = await postSetUp({ transaction: hybridTransaction });

      const outcome = await submitConsent(deps, request, { transactionId: 'txn-1', csrfToken: CSRF_TOKEN, action: 'approve' });
      const [code = ''] = [...db.codes.keys()];
      const [accessToken = ''] = [...db.accessTokens.keys()];

      expect(outcome).toEqual({
        kind: 'authorization_response',
        response: {
          method: 'redirect',
          location: expect.stringMatching(
            new RegExp(
              `^https://rp\\.example\\.com/callback#code=${code}&access_token=${accessToken}&token_type=Bearer&expires_in=3600&scope=openid\\+profile&id_token=[^&]+&state=state-1&iss=https%3A%2F%2Fop\\.example\\.com$`,
            ),
          ),
        },
        cookies: [CLEARED_TRANSACTION_COOKIE],
      });
      expect(db.codes.get(code)).toMatchObject({ subject: 'alice', sessionId: 'sid-1', scope: ['openid', 'profile'], nonce: 'nonce-1' });
      expect(await createProviderStores(db).consentStore.hasConsent('alice', 'client-1', ['openid', 'profile'])).toBe(
        true,
      );
      expect(db.authSessions.has(TRANSACTION_ID)).toBe(false);
    });

    // OIDC Core 1.0 §3.3.2.6: the error goes back in the fragment.
    it('should answer access_denied in the fragment when the End-User denies', async () => {
      const { deps, db, request } = await postSetUp({ transaction: hybridTransaction });

      expect(await submitConsent(deps, request, { transactionId: 'txn-1', csrfToken: CSRF_TOKEN, action: 'deny' })).toEqual({
        kind: 'authorization_response',
        response: { method: 'redirect', location: 'https://rp.example.com/callback#error=access_denied&state=state-1&iss=https%3A%2F%2Fop.example.com' },
        cookies: [CLEARED_TRANSACTION_COOKIE],
      });
      expect(db.codes.size).toBe(0);
      expect(db.accessTokens.size).toBe(0);
    });
  });
});
