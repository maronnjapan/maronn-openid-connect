import type { AuthTransaction } from '@maronn-openid-connect/core';
import { describe, expect, it, vi } from 'vitest';
import {
  authorizationRedirectOf,
  CLIENT_ID,
  REDIRECT_URI,
  secondsAgo,
  SESSION_ID,
  signIn,
  STATE,
  storeTransaction,
  SUBJECT,
  TRANSACTION_ID,
  transactionOf,
} from '../../../../test-support/authorize.js';
import { providerDependencies, TEST_ISSUER } from '../../../../test-support/context.js';
import type { SessionRequestInput } from '../../../session.js';
import { completePromptNoneRequest } from './authenticate-silently.js';

/** The dependencies with the transaction stored, and the session request of a browser that holds the session cookie. */
async function silentSetUp(transaction: AuthTransaction = transactionOf()) {
  const provider = await providerDependencies();
  await storeTransaction(provider.stores, transaction);
  const sessionRequest: SessionRequestInput = { cookie: 'session_id=' + SESSION_ID };
  return { ...provider, transaction, sessionRequest };
}

/** The input of the step for a prompt=none request of the transaction, with the given changes. */
function inputOf(transaction: AuthTransaction, overrides: { promptValues?: string[]; verifiedHintSubject?: string } = {}) {
  return {
    promptValues: ['none'],
    transactionId: TRANSACTION_ID,
    transaction,
    verifiedHintSubject: undefined,
    issuer: TEST_ISSUER,
    responseMode: undefined,
    ...overrides,
  };
}

/** The query of the error redirect the step answers with. */
function errorRedirect(error: string, description: string) {
  return { target: REDIRECT_URI, params: { error, error_description: description, state: STATE, iss: TEST_ISSUER } };
}

describe('completePromptNoneRequest', () => {
  it('should return undefined when the request does not ask for prompt=none', async () => {
    const { deps, stores, transaction, sessionRequest } = await silentSetUp();
    await signIn(stores);
    await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

    expect(await completePromptNoneRequest(deps, inputOf(transaction, { promptValues: ['login'] }), sessionRequest)).toBeUndefined();
  });

  describe('Silent authentication', () => {
    // OIDC Core 1.0 §3.1.2.1: prompt=none succeeds only with an active session and prior consent.
    it('should return the active session when the End-User consented to every requested scope', async () => {
      const authTime = secondsAgo(30);
      const { deps, db, stores, transaction, sessionRequest } = await silentSetUp();
      await signIn(stores, { authTime });
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      expect(await completePromptNoneRequest(deps, inputOf(transaction), sessionRequest)).toEqual({
        session: { subject: SUBJECT, authTime, sessionId: SESSION_ID },
      });
      // The issue-authorization-code step consumes the transaction afterwards.
      expect(db.transactions.has('auth_txn:' + TRANSACTION_ID)).toBe(true);
    });

    // OIDC Core 1.0 §3.1.2.1: the OP MUST NOT show a login screen for prompt=none.
    it('should redirect login_required and drop the transaction when no session is active', async () => {
      const { deps, db, transaction, sessionRequest } = await silentSetUp();

      const outcome = await completePromptNoneRequest(deps, inputOf(transaction), sessionRequest);

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(authorizationRedirectOf(outcome)).toEqual(
        errorRedirect('login_required', 'No active session found. Silent authentication failed.'),
      );
      expect(db.transactions.has('auth_txn:' + TRANSACTION_ID)).toBe(false);
    });

    // OIDC Core 1.0 §3.1.2.1: the OP MUST NOT show a consent screen for prompt=none.
    it('should redirect consent_required when the End-User has not consented to the requested scopes', async () => {
      const { deps, db, stores, transaction, sessionRequest } = await silentSetUp(transactionOf({ scope: 'openid profile' }));
      await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      const outcome = await completePromptNoneRequest(deps, inputOf(transaction), sessionRequest);

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(authorizationRedirectOf(outcome)).toEqual(
        errorRedirect('consent_required', 'Consent has not been granted. Silent authentication cannot show consent UI.'),
      );
      expect(db.transactions.has('auth_txn:' + TRANSACTION_ID)).toBe(false);
    });

    // OIDC Core 1.0 §3.1.2.1: the hint is checked before consent, so the
    // consent of another End-User is never looked up (there is none here).
    it('should redirect login_required when id_token_hint names another End-User than the session', async () => {
      const { deps, stores, transaction, sessionRequest } = await silentSetUp();
      await signIn(stores);

      const outcome = await completePromptNoneRequest(deps, inputOf(transaction, { verifiedHintSubject: 'bob' }), sessionRequest);

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(authorizationRedirectOf(outcome)).toEqual(
        errorRedirect('login_required', 'id_token_hint subject does not match the active session.'),
      );
    });

    // OIDC Core 1.0 §3.1.2.1: max_age cannot trigger re-authentication under prompt=none.
    it('should redirect login_required when the session is older than max_age', async () => {
      const { deps, stores, transaction, sessionRequest } = await silentSetUp(transactionOf({ maxAge: 60 }));
      await signIn(stores, { authTime: secondsAgo(3600) });
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      const outcome = await completePromptNoneRequest(deps, inputOf(transaction), sessionRequest);

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(authorizationRedirectOf(outcome)).toEqual(
        errorRedirect('login_required', 'Session exceeds the requested max_age; re-authentication required'),
      );
    });

    it('should redirect server_error with the failure message when the session lookup fails', async () => {
      const { deps, transaction, sessionRequest } = await silentSetUp();
      const sessionResolver = {
        async resolve() {
          throw new Error('session store is unavailable');
        },
      };

      const outcome = await completePromptNoneRequest({ ...deps, sessionResolver }, inputOf(transaction), sessionRequest);

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(authorizationRedirectOf(outcome)).toEqual(errorRedirect('server_error', 'session store is unavailable'));
    });
  });

  // The edge takes the values out of the request (sessionRequestInputOf() of
  // request.ts); the step hands them to the session resolver as they are.
  describe('Session lookup', () => {
    it('should look the session up by the values it is given', async () => {
      const { deps, stores, transaction } = await silentSetUp();
      const cookie = await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);
      // tenant: a value an app added to SessionRequestInput (session.ts), which must reach the resolver too.
      const sessionRequest = { cookie, tenant: 'acme' };
      const resolve = vi.fn((input: SessionRequestInput) => deps.sessionResolver.resolve(input));

      await completePromptNoneRequest({ ...deps, sessionResolver: { resolve } }, inputOf(transaction), sessionRequest);

      expect(resolve.mock.calls).toEqual([[sessionRequest]]);
    });
  });
});
