import type { AuthTransaction } from '../../../core/index.js';
import { describe, expect, it } from 'vitest';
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
import { totpLogin } from '../../../../test-support/login-methods.js';
import type { OidcProviderOptions } from '../../../app.js';
import type { LoginPolicy } from '../../../login-policy.js';
import type { SessionRequestInput } from '../../../session.js';
import { passwordLogin } from '../../login/password-login.js';
import { completePromptNoneRequest } from './authenticate-silently.js';

/** What the session resolver reads from a request of the browser that holds the session cookie. */
const SESSION_REQUEST: SessionRequestInput = { cookie: 'session_id=' + SESSION_ID };

/** The transaction of a request with prompt=none. */
function silentTransactionOf(overrides: Partial<AuthTransaction> = {}): AuthTransaction {
  return transactionOf({ prompt: 'none', ...overrides });
}

/** The dependencies of a provider with the transaction stored. */
async function silentDependencies(
  transaction: AuthTransaction = silentTransactionOf(),
  options: Partial<OidcProviderOptions> = {},
) {
  const provider = await providerDependencies({ options });
  await storeTransaction(provider.stores, transaction);
  return { ...provider, transaction };
}

function inputOf(transaction: AuthTransaction, overrides: { verifiedHintSubject?: string } = {}) {
  return {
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
    const { deps, stores, transaction } = await silentDependencies(transactionOf({ prompt: 'login' }));
    await signIn(stores);
    await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

    expect(await completePromptNoneRequest(deps, SESSION_REQUEST, inputOf(transaction))).toBeUndefined();
  });

  describe('Silent authentication', () => {
    // OIDC Core 1.0 §3.1.2.1: prompt=none succeeds only with an active session and prior consent.
    it('should return the active session when the End-User consented to every requested scope', async () => {
      const authTime = secondsAgo(30);
      const { deps, db, stores, transaction } = await silentDependencies();
      await signIn(stores, { authTime });
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      expect(await completePromptNoneRequest(deps, SESSION_REQUEST, inputOf(transaction))).toEqual({
        session: { subject: SUBJECT, authTime, sessionId: SESSION_ID },
      });
      // The issue-authorization-code step consumes the transaction afterwards.
      expect(db.transactions.has('auth_txn:' + TRANSACTION_ID)).toBe(true);
    });

    // OIDC Core 1.0 §3.1.2.1: the OP MUST NOT show a login screen for prompt=none.
    it('should redirect login_required and drop the transaction when no session is active', async () => {
      const { deps, db, transaction } = await silentDependencies();

      const outcome = await completePromptNoneRequest(deps, SESSION_REQUEST, inputOf(transaction));

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(authorizationRedirectOf(outcome)).toEqual(
        errorRedirect('login_required', 'No active session found. Silent authentication failed.'),
      );
      expect(db.transactions.has('auth_txn:' + TRANSACTION_ID)).toBe(false);
    });

    // OIDC Core 1.0 §3.1.2.1: the OP MUST NOT show a consent screen for prompt=none.
    it('should redirect consent_required when the End-User has not consented to the requested scopes', async () => {
      const { deps, db, stores, transaction } = await silentDependencies(silentTransactionOf({ scope: 'openid profile' }));
      await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      const outcome = await completePromptNoneRequest(deps, SESSION_REQUEST, inputOf(transaction));

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(authorizationRedirectOf(outcome)).toEqual(
        errorRedirect('consent_required', 'Consent has not been granted. Silent authentication cannot show consent UI.'),
      );
      expect(db.transactions.has('auth_txn:' + TRANSACTION_ID)).toBe(false);
    });

    // OIDC Core 1.0 §3.1.2.1: the hint is checked before consent, so the
    // consent of another End-User is never looked up (there is none here).
    it('should redirect login_required when id_token_hint names another End-User than the session', async () => {
      const { deps, stores, transaction } = await silentDependencies();
      await signIn(stores);

      const outcome = await completePromptNoneRequest(deps, SESSION_REQUEST, inputOf(transaction, { verifiedHintSubject: 'bob' }));

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(authorizationRedirectOf(outcome)).toEqual(
        errorRedirect('login_required', 'id_token_hint subject does not match the active session.'),
      );
    });

    // OIDC Core 1.0 §3.1.2.1: max_age cannot trigger re-authentication under prompt=none.
    it('should redirect login_required when the session is older than max_age', async () => {
      const { deps, stores, transaction } = await silentDependencies(silentTransactionOf({ maxAge: 60 }));
      await signIn(stores, { authTime: secondsAgo(3600) });
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      const outcome = await completePromptNoneRequest(deps, SESSION_REQUEST, inputOf(transaction));

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(authorizationRedirectOf(outcome)).toEqual(
        errorRedirect('login_required', 'Session exceeds the requested max_age; re-authentication required'),
      );
    });

    // OIDC Core 1.0 §3.1.2.1: a login that still needs a method cannot go on without a screen.
    describe('With a loginPolicy', () => {
      const PASSWORD = { method: 'password', amr: ['pwd'], time: secondsAgo(30) };

      /** Alice signed in with the methods and consented, and the client asks for prompt=none. */
      async function silentRequest(loginPolicy: LoginPolicy, loginMethods?: (typeof PASSWORD)[]) {
        const { deps, db, stores, transaction } = await silentDependencies(silentTransactionOf(), {
          loginMethods: [passwordLogin, totpLogin({})],
          loginPolicy,
        });
        await signIn(stores, { loginMethods });
        await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);
        return { outcome: await completePromptNoneRequest(deps, SESSION_REQUEST, inputOf(transaction)), db };
      }

      it('should return the session with its login methods when the policy accepts them', async () => {
        const { outcome } = await silentRequest(() => ({ complete: true }), [PASSWORD]);

        expect(outcome).toMatchObject({ session: { subject: SUBJECT, loginMethods: [PASSWORD] } });
      });

      it.each<[string, (typeof PASSWORD)[] | undefined]>([
        ['lacks a method the policy asks for', [PASSWORD]],
        ['does not say how the End-User signed in', undefined],
      ])('should redirect login_required and drop the transaction when the session %s', async (_name, loginMethods) => {
        const { outcome, db } = await silentRequest(() => ({ next: ['totp'] }), loginMethods);

        expect(authorizationRedirectOf(outcome)).toEqual(
          errorRedirect('login_required', 'The session lacks a login method that this request requires'),
        );
        expect(db.transactions.has('auth_txn:' + TRANSACTION_ID)).toBe(false);
      });
    });

    it('should redirect server_error with the failure message when the session lookup fails', async () => {
      const { deps, transaction } = await silentDependencies();
      const sessionResolver = {
        async resolve(): Promise<never> {
          throw new Error('session store is unavailable');
        },
      };

      const outcome = await completePromptNoneRequest({ ...deps, sessionResolver }, SESSION_REQUEST, inputOf(transaction));

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(authorizationRedirectOf(outcome)).toEqual(errorRedirect('server_error', 'session store is unavailable'));
    });
  });

  // The resolver takes the values the edge took out of the request (session.ts), not the request.
  describe('Values of the request', () => {
    it('should redirect login_required for a request without the session cookie', async () => {
      const { deps, stores, transaction } = await silentDependencies();
      await signIn(stores);

      const outcome = await completePromptNoneRequest(deps, { cookie: null }, inputOf(transaction));

      expect(authorizationRedirectOf(outcome).params).toMatchObject({ error: 'login_required' });
    });

    it('should hand the session resolver the values of the request it was given', async () => {
      const { deps, transaction } = await silentDependencies();
      const received: SessionRequestInput[] = [];
      const sessionResolver = {
        async resolve(input: SessionRequestInput) {
          received.push(input);
          return null;
        },
      };

      await completePromptNoneRequest({ ...deps, sessionResolver }, SESSION_REQUEST, inputOf(transaction));

      expect(received).toEqual([SESSION_REQUEST]);
    });
  });
});
