import type { AuthTransaction } from '../../../core/index.js';
import { describe, expect, it, vi } from 'vitest';
import {
  CLIENT_ID,
  secondsAgo,
  SESSION_ID,
  signIn,
  storeTransaction,
  SUBJECT,
  TRANSACTION_ID,
  transactionOf,
} from '../../../../test-support/authorize.js';
import { providerDependencies } from '../../../../test-support/context.js';
import { totpLogin } from '../../../../test-support/login-methods.js';
import type { LoginPolicy, LoginPolicyInput } from '../../../login-policy.js';
import type { CompletedLoginMethod, SessionRequestInput } from '../../../session.js';
import { passwordLogin } from '../../login/password-login.js';
import { reuseExistingSession } from './reuse-session.js';

const TRANSACTION_COOKIE = '__Host-oidc_txn=txn-1; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600';

/** What the session resolver reads from a request of the browser that holds the session cookie. */
const SESSION_REQUEST: SessionRequestInput = { cookie: 'session_id=' + SESSION_ID };

function inputOf(
  overrides: { transaction?: AuthTransaction; verifiedHintSubject?: string } = {},
) {
  return {
    transactionId: TRANSACTION_ID,
    transaction: transactionOf(),
    transactionTtlSeconds: 600,
    verifiedHintSubject: undefined,
    ...overrides,
  };
}

describe('reuseExistingSession', () => {
  describe('Session reused', () => {
    // OIDC Core 1.0 §3.1.2.3: an active session with prior consent needs no interaction.
    it('should return the session when the End-User already consented to the requested scopes', async () => {
      const authTime = secondsAgo(30);
      const { deps, stores } = await providerDependencies();
      await signIn(stores, { authTime });
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      expect(await reuseExistingSession(deps, SESSION_REQUEST, inputOf())).toEqual({
        session: { subject: SUBJECT, authTime, sessionId: SESSION_ID },
      });
    });

    it('should continue on the consent screen and hand the login over to it when consent is missing', async () => {
      const authTime = secondsAgo(30);
      const { deps, db, stores } = await providerDependencies();
      await signIn(stores, { authTime });

      expect(await reuseExistingSession(deps, SESSION_REQUEST, inputOf())).toEqual({ kind: 'consent', transactionId: TRANSACTION_ID, cookies: [TRANSACTION_COOKIE] });
      expect(db.authSessions.get(TRANSACTION_ID)).toEqual({ subject: SUBJECT, authTime, sessionId: SESSION_ID });
    });

    // OIDC Core 1.0 §3.1.2.1: prompt=consent MUST prompt for consent again.
    it('should continue on the consent screen for prompt=consent even with prior consent', async () => {
      const { deps, stores } = await providerDependencies();
      await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      expect(await reuseExistingSession(deps, SESSION_REQUEST, inputOf({ transaction: transactionOf({ prompt: 'consent' }) }))).toEqual({
        kind: 'consent',
      transactionId: TRANSACTION_ID,
        cookies: [TRANSACTION_COOKIE],
      });
    });
  });

  // undefined: the pipeline continues on the login screen.
  describe('Session not reused', () => {
    // OIDC Core 1.0 §3.1.2.1: login and select_account force the End-User to interact.
    it.each(['login', 'select_account'])('should return undefined for prompt=%s despite an active session', async (prompt) => {
      const { deps, stores } = await providerDependencies();
      await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      expect(await reuseExistingSession(deps, SESSION_REQUEST, inputOf({ transaction: transactionOf({ prompt }) }))).toBeUndefined();
    });

    it('should return undefined when no session is active', async () => {
      const { deps } = await providerDependencies();

      expect(await reuseExistingSession(deps, SESSION_REQUEST, inputOf())).toBeUndefined();
    });

    // OIDC Core 1.0 §3.1.2.1: max_age bounds how old the authentication may be.
    it('should return undefined when the session is older than max_age', async () => {
      const { deps, stores } = await providerDependencies();
      await signIn(stores, { authTime: secondsAgo(3600) });
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      expect(await reuseExistingSession(deps, SESSION_REQUEST, inputOf({ transaction: transactionOf({ maxAge: 60 }) }))).toBeUndefined();
    });

    // OIDC Core 1.0 §3.1.2.1: a code is never issued for another End-User than the hint names.
    it('should return undefined when id_token_hint names another End-User than the session', async () => {
      const { deps, db, stores } = await providerDependencies();
      await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      expect(await reuseExistingSession(deps, SESSION_REQUEST, inputOf({ verifiedHintSubject: 'bob' }))).toBeUndefined();
      expect(db.authSessions.size).toBe(0);
    });

    it('should return undefined for a request without the session cookie', async () => {
      const { deps, stores } = await providerDependencies();
      await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      expect(await reuseExistingSession(deps, { cookie: null }, inputOf())).toBeUndefined();
    });

    // The resolver takes the values the edge took out of the request (session.ts), not the request.
    it('should hand the session resolver the values of the request it was given', async () => {
      const { deps } = await providerDependencies();
      const received: SessionRequestInput[] = [];
      const sessionResolver = {
        async resolve(input: SessionRequestInput) {
          received.push(input);
          return null;
        },
      };

      await reuseExistingSession({ ...deps, sessionResolver }, SESSION_REQUEST, inputOf());

      expect(received).toEqual([SESSION_REQUEST]);
    });
  });

  // OIDC Core 1.0 §3.1.2.3: the methods of the session decide whether the End-User authenticates again.
  describe('With a loginPolicy', () => {
    const PASSWORD: CompletedLoginMethod = { method: 'password', amr: ['pwd'], time: secondsAgo(30) };

    /** A provider with a password and a TOTP login, a stored transaction and a browser with alice's session. */
    async function setUp(loginPolicy: LoginPolicy, session: Parameters<typeof signIn>[1], transaction = transactionOf()) {
      const provider = await providerDependencies({
        options: { loginMethods: [passwordLogin, totpLogin({ [SUBJECT]: 'secret-of-alice' })], loginPolicy },
      });
      await storeTransaction(provider.stores, transaction);
      await signIn(provider.stores, session);
      const stored = () => provider.db.transactions.get('auth_txn:' + TRANSACTION_ID)?.value;
      return { ...provider, transaction, stored };
    }

    it('should reuse the session with its login methods when the policy accepts them', async () => {
      const policy = vi.fn((_input: LoginPolicyInput) => ({ complete: true }) as const);
      const authTime = secondsAgo(30);
      const transaction = transactionOf({ scope: 'openid email', acrValues: 'urn:example:mfa' });
      const { deps, stores } = await setUp(policy, { authTime, loginMethods: [PASSWORD] }, transaction);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid', 'email']);

      expect(await reuseExistingSession(deps, SESSION_REQUEST, inputOf({ transaction }))).toEqual({
        session: { subject: SUBJECT, authTime, sessionId: SESSION_ID, loginMethods: [PASSWORD] },
      });
      expect(policy.mock.calls).toEqual([
        [
          {
            subject: SUBJECT,
            completed: [PASSWORD],
            clientId: CLIENT_ID,
            scopes: ['openid', 'email'],
            requestedAcrValues: 'urn:example:mfa',
            request: SESSION_REQUEST,
          },
        ],
      ]);
    });

    it('should keep the login methods in the transaction when the consent screen comes next', async () => {
      const transaction = { ...transactionOf(), responseMode: 'form_post' };
      const { deps, stored } = await setUp(() => ({ complete: true }), { loginMethods: [PASSWORD] }, transaction);

      const outcome = await reuseExistingSession(deps, SESSION_REQUEST, inputOf({ transaction: transactionOf() }));

      expect(outcome).toMatchObject({ kind: 'consent', transactionId: TRANSACTION_ID });
      // The stored transaction holds the response mode, which the transaction the step was handed does not.
      expect(stored()).toEqual({ ...transaction, loginMethods: [PASSWORD] });
    });

    it('should continue on the login screen for the missing methods only', async () => {
      const transaction = { ...transactionOf(), responseMode: 'form_post' };
      const { deps, db, stores, stored } = await setUp(() => ({ next: ['totp'] }), { loginMethods: [PASSWORD] }, transaction);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      expect(await reuseExistingSession(deps, SESSION_REQUEST, inputOf({ transaction: transactionOf() }))).toBeUndefined();
      expect(stored()).toEqual({
        ...transaction,
        loginProgress: { subject: SUBJECT, completed: [PASSWORD], next: ['totp'] },
      });
      expect(db.authSessions.size).toBe(0);
    });

    // A session of before the policy was configured has no record of its login: every method is asked again.
    it('should ask for a whole login when the session does not say how the End-User signed in', async () => {
      const policy = vi.fn(() => ({ complete: true }) as const);
      const { deps, stored, transaction, stores } = await setUp(policy, {});
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      expect(await reuseExistingSession(deps, SESSION_REQUEST, inputOf())).toBeUndefined();
      expect(policy).not.toHaveBeenCalled();
      expect(stored()).toEqual(transaction);
    });

    // OIDC Core 1.0 §3.1.2.1: these requests ask for a new authentication, so what the session proved does not count.
    it.each<[string, Parameters<typeof inputOf>[0]]>([
      ['prompt=login', { transaction: transactionOf({ prompt: 'login' }) }],
      ['a session older than max_age', { transaction: transactionOf({ maxAge: 5 }) }],
      ['an id_token_hint of another End-User', { verifiedHintSubject: 'bob' }],
    ])('should ask for a whole login for %s', async (_name, overrides) => {
      const policy = vi.fn(() => ({ next: ['totp'] }));
      const { deps, stored, transaction } = await setUp(policy, { loginMethods: [PASSWORD] });

      expect(await reuseExistingSession(deps, SESSION_REQUEST, inputOf(overrides))).toBeUndefined();
      expect(policy).not.toHaveBeenCalled();
      expect(stored()).toEqual(transaction);
    });
  });
});
