import type { AuthTransaction } from '@maronn-openid-connect/core';
import { describe, expect, it, vi } from 'vitest';
import {
  CLIENT_ID,
  secondsAgo,
  SESSION_ID,
  signIn,
  SUBJECT,
  TRANSACTION_ID,
  transactionOf,
} from '../../../../test-support/authorize.js';
import { providerDependencies } from '../../../../test-support/context.js';
import type { SessionRequestInput } from '../../../session.js';
import { reuseExistingSession } from './reuse-session.js';

const TRANSACTION_COOKIE = '__Host-oidc_txn=txn-1; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600';

/** The dependencies of a provider, and the session request of a browser that holds the session cookie. */
async function ssoSetUp() {
  const provider = await providerDependencies();
  const sessionRequest: SessionRequestInput = { cookie: 'session_id=' + SESSION_ID };
  return { ...provider, sessionRequest };
}

/** The input of the step for the transaction of the test client, with the given changes. */
function inputOf(
  overrides: { promptValues?: string[]; transaction?: AuthTransaction; verifiedHintSubject?: string } = {},
) {
  return {
    promptValues: [],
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
      const { deps, stores, sessionRequest } = await ssoSetUp();
      await signIn(stores, { authTime });
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      expect(await reuseExistingSession(deps, inputOf(), sessionRequest)).toEqual({
        session: { subject: SUBJECT, authTime, sessionId: SESSION_ID },
      });
    });

    it('should continue on the consent screen and hand the login over to it when consent is missing', async () => {
      const authTime = secondsAgo(30);
      const { deps, db, stores, sessionRequest } = await ssoSetUp();
      await signIn(stores, { authTime });

      expect(await reuseExistingSession(deps, inputOf(), sessionRequest)).toEqual({ kind: 'consent', transactionId: TRANSACTION_ID, cookies: [TRANSACTION_COOKIE] });
      expect(db.authSessions.get(TRANSACTION_ID)).toEqual({ subject: SUBJECT, authTime, sessionId: SESSION_ID });
    });

    // OIDC Core 1.0 §3.1.2.1: prompt=consent MUST prompt for consent again.
    it('should continue on the consent screen for prompt=consent even with prior consent', async () => {
      const { deps, stores, sessionRequest } = await ssoSetUp();
      await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      expect(await reuseExistingSession(deps, inputOf({ promptValues: ['consent'] }), sessionRequest)).toEqual({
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
      const { deps, stores, sessionRequest } = await ssoSetUp();
      await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      expect(await reuseExistingSession(deps, inputOf({ promptValues: [prompt] }), sessionRequest)).toBeUndefined();
    });

    it('should return undefined when no session is active', async () => {
      const { deps, sessionRequest } = await ssoSetUp();

      expect(await reuseExistingSession(deps, inputOf(), sessionRequest)).toBeUndefined();
    });

    // OIDC Core 1.0 §3.1.2.1: max_age bounds how old the authentication may be.
    it('should return undefined when the session is older than max_age', async () => {
      const { deps, stores, sessionRequest } = await ssoSetUp();
      await signIn(stores, { authTime: secondsAgo(3600) });
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      expect(await reuseExistingSession(deps, inputOf({ transaction: transactionOf({ maxAge: 60 }) }), sessionRequest)).toBeUndefined();
    });

    // OIDC Core 1.0 §3.1.2.1: a code is never issued for another End-User than the hint names.
    it('should return undefined when id_token_hint names another End-User than the session', async () => {
      const { deps, db, stores, sessionRequest } = await ssoSetUp();
      await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      expect(await reuseExistingSession(deps, inputOf({ verifiedHintSubject: 'bob' }), sessionRequest)).toBeUndefined();
      expect(db.authSessions.size).toBe(0);
    });
  });

  // The edge takes the values out of the request (sessionRequestInputOf() of
  // request.ts); the step hands them to the session resolver as they are.
  describe('Session lookup', () => {
    it('should look the session up by the values it is given', async () => {
      const { deps, stores } = await ssoSetUp();
      const cookie = await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);
      // tenant: a value an app added to SessionRequestInput (session.ts), which must reach the resolver too.
      const sessionRequest = { cookie, tenant: 'acme' };
      const resolve = vi.fn((input: SessionRequestInput) => deps.sessionResolver.resolve(input));

      await reuseExistingSession({ ...deps, sessionResolver: { resolve } }, inputOf(), sessionRequest);

      expect(resolve.mock.calls).toEqual([[sessionRequest]]);
    });
  });
});
