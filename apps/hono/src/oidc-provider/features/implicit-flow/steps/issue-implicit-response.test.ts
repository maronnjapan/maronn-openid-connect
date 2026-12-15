import type { AuthTransaction } from '@maronn-openid-connect/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerTestClient } from '../../../../test-support/authorize.js';
import { providerDependencies, TEST_ISSUER } from '../../../../test-support/context.js';
import {
  REDIRECT_URI,
  TRANSACTION_ID,
  sampleTransaction,
  storeTransaction,
} from '../../../../test-support/screens.js';
import { decodeJwt } from '../../../../test-support/token.js';
import type { ClientRegistration } from '../../../config.js';
import { buildClearedTransactionCookie } from '../../../cookies.js';
import { createEmptyDatabase } from '../../../db/memory/database.js';
import { RESTRICTED_SCOPE_SUBJECTS } from '../../../scopes.js';
import { sessionIdClaimOf } from '../../../session.js';
import { defineFeature, type Feature, type SessionAuthorizationResponseInput } from '../../feature.js';
import { issueImplicitConsentResponse } from './issue-implicit-response.js';

/**
 * The features identifiesSessionsOf() (features/feature.ts) reads: those of
 * this app (features/enabled.ts) unless a test sets its own list. The reader
 * is replaced rather than the list, so the other hooks (the response modes,
 * say) still come from the features of this app.
 */
const sessionFeatures = vi.hoisted(() => ({ list: undefined as readonly Feature[] | undefined }));
/**
 * The features authorizationResponseExtrasOf() (features/feature.ts) reads:
 * none unless a test sets its own list, so the responses of the other tests
 * carry only what this step puts into them.
 */
const responseFeatures = vi.hoisted(() => ({ list: [] as readonly Feature[] }));
vi.mock('../../feature.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../feature.js')>();
  return {
    ...actual,
    identifiesSessionsOf: (features: readonly Feature[]) => actual.identifiesSessionsOf(sessionFeatures.list ?? features),
    authorizationResponseExtrasOf: (_features: readonly Feature[], input: SessionAuthorizationResponseInput) =>
      actual.authorizationResponseExtrasOf(responseFeatures.list, input),
  };
});

/** A feature that has the provider identify the browser sessions to the clients (a logout feature). */
const identifyingSessions = defineFeature({ id: 'logout-notification', session: { identifiesSessions: true } });

/**
 * A feature that adds a parameter and a cookie to a successful authorization
 * response (as session-management adds session_state and its browser state
 * cookie), and records what it was handed.
 */
function addingToResponses() {
  const handed: SessionAuthorizationResponseInput[] = [];
  const feature = defineFeature({
    id: 'response-extras',
    session: {
      authorizationResponse: async (input) => {
        handed.push(input);
        return { parameters: { session_state: 'hash.salt', state: 'replaced' }, cookies: ['browser_state=value; Path=/'] };
      },
    },
  });
  return { feature, handed };
}

const NOW_SECONDS = 1767225600; // 2026-01-01T00:00:00Z
const session = { subject: 'alice', authTime: NOW_SECONDS - 30, sessionId: 'sid-1' };

/** A transaction of the Implicit Flow as /authorize stores it, answered in the fragment. */
function implicitTransaction(overrides: Partial<AuthTransaction> & { responseMode?: string } = {}): AuthTransaction {
  return sampleTransaction({ responseType: 'id_token token', nonce: 'nonce-1', responseMode: 'fragment', ...overrides } as Partial<AuthTransaction>);
}

/** Store the transaction, sign alice in for it and approve it. */
async function approve(transaction: AuthTransaction, client: Partial<ClientRegistration> = {}) {
  const db = createEmptyDatabase();
  await storeTransaction(db, transaction);
  const context = await providerDependencies({ db });
  await registerTestClient(db, client);
  await context.stores.authSessionStore.set(TRANSACTION_ID, session);
  const outcome = await issueImplicitConsentResponse(context.deps, {
    transactionId: TRANSACTION_ID,
    transaction,
    session,
    issuer: TEST_ISSUER,
  });
  return { ...context, outcome };
}

/** The parameters in the fragment of the redirect the outcome answers with. */
function fragmentOf(outcome: unknown): { target: string; params: Record<string, string> } {
  const url = new URL((outcome as { response: { location: string } }).response.location);
  return { target: url.origin + url.pathname + url.search, params: Object.fromEntries(new URLSearchParams(url.hash.slice(1))) };
}

describe('issueImplicitConsentResponse', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(NOW_SECONDS * 1000));
  });
  afterEach(() => {
    vi.useRealTimers();
    sessionFeatures.list = undefined;
    responseFeatures.list = [];
  });

  describe('Authorization Code Flow', () => {
    // The steps after this one issue the code.
    it('should return undefined and keep the transaction of response_type=code', async () => {
      const { db, outcome } = await approve(sampleTransaction());

      expect(outcome).toBeUndefined();
      expect(db.transactions.has('auth_txn:' + TRANSACTION_ID)).toBe(true);
    });
  });

  describe('Authorization response', () => {
    // OIDC Core 1.0 §3.2.2.5 / RFC 9207 §2: the tokens, the state and iss in
    // the fragment; the transaction cookie is cleared.
    it('should redirect with the tokens, the state and iss in the fragment and clear the transaction cookie', async () => {
      const { outcome } = await approve(implicitTransaction());

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      const { target, params } = fragmentOf(outcome);
      expect(target).toBe(REDIRECT_URI);
      expect(params).toEqual({
        access_token: expect.any(String),
        token_type: 'Bearer',
        expires_in: '3600',
        scope: 'openid profile',
        id_token: expect.any(String),
        state: 'state-1',
        iss: TEST_ISSUER,
      });
      expect(outcome).toMatchObject({ cookies: [buildClearedTransactionCookie()] });
    });

    // OIDC Core 1.0 §3.2.2.10: the ID Token carries the nonce of the request.
    it('should issue an ID Token for alice with the nonce of the request', async () => {
      const { outcome } = await approve(implicitTransaction({ responseType: 'id_token' }));

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      const { params } = fragmentOf(outcome);
      expect(Object.keys(params)).toEqual(['id_token', 'state', 'iss']);
      expect(decodeJwt(params['id_token'] ?? '').payload).toMatchObject({ sub: 'alice', aud: 'client-1', nonce: 'nonce-1' });
    });

    // OAuth 2.0 Form Post Response Mode §2: the response mode the request asked for.
    it('should post the tokens when the request asked for response_mode=form_post', async () => {
      const { outcome } = await approve(implicitTransaction({ responseType: 'id_token', responseMode: 'form_post' }));

      expect(outcome).toEqual({
        kind: 'authorization_response',
        response: {
          method: 'form_post',
          action: REDIRECT_URI,
          fields: { id_token: expect.any(String), state: 'state-1', iss: TEST_ISSUER },
        },
        cookies: [buildClearedTransactionCookie()],
      });
    });

    // OAuth 2.0 Multiple Response Type Encoding Practices §3 / §5: never the
    // query, even for a transaction that stores no response mode.
    it('should answer in the fragment when the transaction stores no response mode', async () => {
      const { outcome } = await approve(implicitTransaction({ responseType: 'id_token', responseMode: undefined }));

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(Object.keys(fragmentOf(outcome).params)).toEqual(['id_token', 'state', 'iss']);
    });
  });

  describe('Grant', () => {
    // One-time use: the transaction cannot be approved twice.
    it('should finish the transaction and discard the login hand-off', async () => {
      const { db } = await approve(implicitTransaction());

      expect(db.transactions.has('auth_txn:' + TRANSACTION_ID)).toBe(false);
      expect(db.authSessions.has(TRANSACTION_ID)).toBe(false);
    });

    // OIDC Core 1.0 §3.1.2.1: a later prompt=none finds the consent, and
    // withdrawing it revokes the access token of the grant.
    it('should record the consent and the grant of the access token', async () => {
      const { db, stores } = await approve(implicitTransaction());

      const [record] = [...db.accessTokens.values()];
      expect(await stores.consentStore.hasConsent('alice', 'client-1', ['openid', 'profile'])).toBe(true);
      expect([...(db.consentGrants.get('alice')?.get('client-1') ?? [])]).toEqual([record?.grantId]);
    });
  });

  describe('Scope policy', () => {
    beforeEach(() => {
      RESTRICTED_SCOPE_SUBJECTS['reports.read'] = ['bob'];
    });
    afterEach(() => {
      delete RESTRICTED_SCOPE_SUBJECTS['reports.read'];
    });

    // RFC 6749 §3.3: a scope the End-User cannot hold narrows the grant.
    it('should issue the tokens for the scopes the End-User may be granted', async () => {
      const { db, outcome } = await approve(implicitTransaction({ scope: 'openid reports.read' }));

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(fragmentOf(outcome).params['scope']).toBe('openid');
      expect([...db.accessTokens.values()].map((record) => record.scope)).toEqual([['openid']]);
    });
  });

  describe('Errors', () => {
    // OIDC Core 1.0 §3.2.2.6: the error goes back to the client in the fragment.
    it('should answer server_error in the fragment, recording no consent, when no ID Token signing key has the registered alg', async () => {
      const { outcome, stores } = await approve(implicitTransaction(), { idTokenSignedResponseAlg: 'ES256' });

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(fragmentOf(outcome).params).toEqual({
        error: 'server_error',
        error_description: 'No ID Token signing key registered for alg ES256',
        state: 'state-1',
        iss: TEST_ISSUER,
      });
      expect(outcome).toMatchObject({ cookies: [buildClearedTransactionCookie()] });
      expect(await stores.consentStore.hasConsent('alice', 'client-1', ['openid'])).toBe(false);
    });
  });

  // OIDC Front-Channel Logout 1.0 §3 / Back-Channel Logout 1.0 §2.1 / §2.3: the ID Token carries the sid of the
  // session the End-User signed in with, and the logout endpoint tells the clients the session logged into.
  describe('Session identification', () => {
    it('should put the sid of the session into the ID Token and record the client in the browser session when a feature identifies the browser sessions', async () => {
      sessionFeatures.list = [identifyingSessions];

      const { outcome, stores } = await approve(implicitTransaction());

      expect(decodeJwt(fragmentOf(outcome).params['id_token'] ?? '').payload['sid']).toBe(await sessionIdClaimOf(session.sessionId));
      expect(await stores.browserSessionStore.listClients(session.sessionId)).toEqual(['client-1']);
    });

    it('should put no sid into the ID Token and record no client when no feature identifies the browser sessions', async () => {
      sessionFeatures.list = [defineFeature({ id: 'other' })];

      const { db, outcome } = await approve(implicitTransaction());

      expect(decodeJwt(fragmentOf(outcome).params['id_token'] ?? '').payload).not.toHaveProperty('sid');
      expect(db.browserSessionClients.size).toBe(0);
    });
  });
  // OpenID Connect Session Management 1.0 §2: a successful authentication response of a browser session carries
  // session_state, and the response sets the browser state cookie the check_session_iframe reads. An error
  // response gets neither (agreed 案 A of the ledger case session-state-in-error).
  describe('Extras of the features', () => {
    it('should add the parameters of the features before the ones of the tokens, and their cookies after the one that clears the transaction', async () => {
      const { feature } = addingToResponses();
      responseFeatures.list = [feature];

      const { outcome } = await approve(implicitTransaction());

      expect(fragmentOf(outcome).params).toMatchObject({ session_state: 'hash.salt', state: 'state-1' });
      expect(outcome).toMatchObject({ cookies: [buildClearedTransactionCookie(), 'browser_state=value; Path=/'] });
    });

    it('should hand the client, the redirect_uri and the session id of the response to the features', async () => {
      const { feature, handed } = addingToResponses();
      responseFeatures.list = [feature];

      await approve(implicitTransaction());

      expect(handed).toEqual([{ clientId: 'client-1', redirectUri: REDIRECT_URI, sessionId: session.sessionId }]);
    });

    it('should add nothing to an error response', async () => {
      const { feature, handed } = addingToResponses();
      responseFeatures.list = [feature];

      const { outcome } = await approve(implicitTransaction(), { idTokenSignedResponseAlg: 'ES256' });

      expect(fragmentOf(outcome).params).not.toHaveProperty('session_state');
      expect(outcome).toMatchObject({ cookies: [buildClearedTransactionCookie()] });
      expect(handed).toEqual([]);
    });
  });
});
