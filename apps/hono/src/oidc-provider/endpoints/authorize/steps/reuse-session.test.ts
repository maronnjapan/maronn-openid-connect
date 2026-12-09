import type { AuthTransaction } from '@maronn-openid-connect/core';
import { describe, expect, it } from 'vitest';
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

/** What the session resolver reads from a request of the browser that holds the session cookie. */
const SESSION_REQUEST: SessionRequestInput = { cookie: 'session_id=' + SESSION_ID };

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

      expect(await reuseExistingSession(deps, SESSION_REQUEST, inputOf({ promptValues: ['consent'] }))).toEqual({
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

      expect(await reuseExistingSession(deps, SESSION_REQUEST, inputOf({ promptValues: [prompt] }))).toBeUndefined();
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
});
