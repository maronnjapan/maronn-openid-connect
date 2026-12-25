import type { AuthTransaction } from '../../../core/index.js';
import type { OidcProviderOptions } from '../../../app.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RECORDED_RESPONSE,
  authorizationRedirectOf,
  CLIENT_ID,
  CODE_CHALLENGE,
  jwtClaimsOf,
  NONCE,
  recordingResponseMode,
  REDIRECT_URI,
  registerTestClient,
  SESSION_ID,
  STATE,
  storeTransaction,
  SUBJECT,
  TRANSACTION_ID,
  transactionOf,
} from '../../../../test-support/authorize.js';
import { providerDependencies, TEST_ISSUER } from '../../../../test-support/context.js';
import type { AuthorizationResponseMode } from '../response-mode.js';
import { issueAuthorizationCodeResponse } from './issue-authorization-code.js';
import { defineFeature, type Feature, type SessionAuthorizationResponseInput } from '../../../features/feature.js';
import { sessionIdClaimOf } from '../../../session.js';
/**
 * The features identifiesSessionsOf() (features/feature.ts) reads: those of
 * this app (features/enabled.ts) unless a test sets its own list. The reader
 * is replaced rather than the list, so the other hooks (the response types of
 * the Implicit Flow, say) still come from the features of this app.
 */
const sessionFeatures = vi.hoisted(() => ({ list: undefined as readonly Feature[] | undefined }));
/**
 * The features authorizationResponseExtrasOf() (features/feature.ts) reads:
 * none unless a test sets its own list (beforeEach), so the responses of the
 * other tests carry only what this step puts into them.
 */
const responseFeatures = vi.hoisted(() => ({ list: [] as readonly Feature[] }));
vi.mock('../../../features/feature.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../features/feature.js')>();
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
        return { parameters: { session_state: 'hash.salt' }, cookies: ['browser_state=value; Path=/'] };
      },
    },
  });
  return { feature, handed };
}

const NOW_SECONDS = Math.floor(new Date('2026-01-01T00:00:00Z').getTime() / 1000);
const AUTH_TIME = NOW_SECONDS - 30;
const RANDOM_VALUE = /^[A-Za-z0-9_-]{43}$/;

/** Issue the code for the stored transaction of the signed-in End-User. */
async function issue(
  input: {
    options?: Partial<OidcProviderOptions>;
    responseMode?: AuthorizationResponseMode;
    transaction?: AuthTransaction;
    /** Register the test client first, as a response type that signs an ID Token needs. */
    client?: boolean;
  } = {},
) {
  const context = await providerDependencies({ options: input.options });
  if (input.client) await registerTestClient(context.db);
  const transaction = input.transaction ?? transactionOf({ scope: 'openid profile' });
  await storeTransaction(context.stores, transaction);
  const outcome = await issueAuthorizationCodeResponse(context.deps, {
    transactionId: TRANSACTION_ID,
    transaction,
    session: { subject: SUBJECT, authTime: AUTH_TIME, sessionId: SESSION_ID },
    issuer: TEST_ISSUER,
    responseMode: input.responseMode,
  });
  return { ...context, outcome };
}

describe('issueAuthorizationCodeResponse', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW_SECONDS * 1000);
  });

  afterEach(() => {
    vi.useRealTimers();
    sessionFeatures.list = undefined;
    responseFeatures.list = [];
  });

  describe('Authorization response', () => {
    // OIDC Core 1.0 §3.1.2.5 / RFC 9207 §2
    it('should redirect to the redirect_uri with the stored code, the state and iss', async () => {
      const { db, outcome } = await issue();

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      const { target, params } = authorizationRedirectOf(outcome);

      expect(target).toBe(REDIRECT_URI);
      expect(params).toEqual({ code: expect.stringMatching(RANDOM_VALUE), state: STATE, iss: TEST_ISSUER });
      expect([...db.codes.keys()]).toEqual([params['code']]);
    });

    // OIDC Core 1.0 §2: the token endpoint hands the amr of the login to the acrResolver.
    it('should keep the amr of the login methods of the reused session with the code', async () => {
      const { deps, db, stores } = await providerDependencies();
      const transaction = transactionOf();
      await storeTransaction(stores, transaction);
      const loginMethods = [
        { method: 'password', amr: ['pwd'], time: AUTH_TIME },
        { method: 'totp', amr: ['otp'], time: AUTH_TIME },
      ];

      await issueAuthorizationCodeResponse(deps, {
        transactionId: TRANSACTION_ID,
        transaction,
        session: { subject: SUBJECT, authTime: AUTH_TIME, sessionId: SESSION_ID, loginMethods },
        issuer: TEST_ISSUER,
        responseMode: undefined,
      });

      expect([...db.codes.values()]).toMatchObject([{ loginAmr: ['pwd', 'otp'] }]);
    });

    it('should hand the code and the state to the response mode the request asked for', async () => {
      const { responseMode, respond } = recordingResponseMode();

      const { db, outcome } = await issue({ responseMode });

      expect(outcome).toEqual({ kind: 'authorization_response', response: RECORDED_RESPONSE, cookies: [] });
      expect(respond.mock.calls).toEqual([[REDIRECT_URI, { code: [...db.codes.keys()][0], state: STATE }]]);
    });
  });

  // OIDC Core 1.0 §3.2.2.5: a response type a feature answers gets its
  // tokens from the feature in place of a code.
  describe('Response types of the features', () => {
    it('should hand a transaction of response_type=id_token to the Implicit Flow, which answers in the fragment without a code', async () => {
      const { deps, db, stores } = await providerDependencies();
      const transaction = transactionOf({ responseType: 'id_token' });
      await storeTransaction(stores, transaction);

      const outcome = await issueAuthorizationCodeResponse(deps, {
        transactionId: TRANSACTION_ID,
        transaction,
        session: { subject: SUBJECT, authTime: AUTH_TIME, sessionId: SESSION_ID },
        issuer: TEST_ISSUER,
        responseMode: undefined,
      });

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect' } });
      const location = new URL((outcome as { response: { location: string } }).response.location);
      expect(location.origin + location.pathname + location.search).toBe(REDIRECT_URI);
      expect(Object.keys(Object.fromEntries(new URLSearchParams(location.hash.slice(1))))).toEqual([
        'id_token',
        'state',
        'iss',
      ]);
      expect(db.codes.size).toBe(0);
    });

    // OIDC Core 1.0 §3.3.2.5: the Hybrid Flow returns the code together with the tokens.
    it('should hand a transaction of response_type=code id_token token to the Hybrid Flow, which answers with the code and the tokens in the fragment', async () => {
      const { deps, db, stores } = await providerDependencies();
      const transaction = transactionOf({ responseType: 'code id_token token' });
      await storeTransaction(stores, transaction);

      const outcome = await issueAuthorizationCodeResponse(deps, {
        transactionId: TRANSACTION_ID,
        transaction,
        session: { subject: SUBJECT, authTime: AUTH_TIME, sessionId: SESSION_ID },
        issuer: TEST_ISSUER,
        responseMode: undefined,
      });

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect' } });
      const location = new URL((outcome as { response: { location: string } }).response.location);
      expect(location.origin + location.pathname + location.search).toBe(REDIRECT_URI);
      const params = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
      expect(Object.keys(params)).toEqual(['code', 'access_token', 'token_type', 'expires_in', 'scope', 'id_token', 'state', 'iss']);
      expect([...db.codes.keys()]).toEqual([params['code']]);
    });
  });

  describe('Stored code', () => {
    // OIDC Core 1.0 §3.1.3.1: the code carries the request for the token endpoint
    // and is short-lived (authorizationCodeTtl, 300 seconds by default).
    it('should store the code with the request of the transaction, the session and a five-minute lifetime', async () => {
      const { db } = await issue();

      expect([...db.codes.values()]).toEqual([
        {
          code: expect.stringMatching(RANDOM_VALUE),
          grantId: expect.stringMatching(RANDOM_VALUE),
          clientId: CLIENT_ID,
          redirectUri: REDIRECT_URI,
          redirectUriExplicit: true,
          scope: ['openid', 'profile'],
          subject: SUBJECT,
          used: false,
          expiresAt: NOW_SECONDS + 300,
          authTime: AUTH_TIME,
          codeChallenge: CODE_CHALLENGE,
          codeChallengeMethod: 'S256',
          nonce: NONCE,
          sessionId: SESSION_ID,
          transactionId: TRANSACTION_ID,
        },
      ]);
    });

    // RFC 9449 §10: the code of a request bound to a key (dpop_jkt) carries the key
    // of the transaction to the token endpoint.
    it('should carry the confirmation of the transaction into the stored code', async () => {
      const cnf = { jkt: 'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs' };

      const { db } = await issue({ transaction: { ...transactionOf({ scope: 'openid profile' }), cnf } as AuthTransaction });

      expect([...db.codes.values()]).toEqual([expect.objectContaining({ clientId: CLIENT_ID, subject: SUBJECT, cnf })]);
    });

    it('should give the code the lifetime the provider settings configure', async () => {
      const { db } = await issue({ options: { config: { authorizationCodeTtl: 60 } } });

      expect([...db.codes.values()].map((code) => code.expiresAt)).toEqual([NOW_SECONDS + 60]);
    });

    // OAuth 2.1 §4.1.2: a transaction yields one code at most.
    it('should delete the transaction', async () => {
      const { db } = await issue();

      expect(db.transactions.has('auth_txn:' + TRANSACTION_ID)).toBe(false);
    });

    // Removing the End-User's consent later revokes the tokens of this grant.
    it('should record the grant under the consent of the End-User to the client', async () => {
      const { db } = await issue();

      const [code] = [...db.codes.values()];
      expect(db.consentGrants.get(SUBJECT)?.get(CLIENT_ID)).toEqual(new Set([code?.grantId]));
    });

    it('should issue the code without recording a grant when the consent resolver does not record grants', async () => {
      const { db, outcome } = await issue({
        options: { consentResolver: { hasConsent: async () => true } },
      });

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(authorizationRedirectOf(outcome).params).toEqual({
        code: [...db.codes.keys()][0],
        state: STATE,
        iss: TEST_ISSUER,
      });
      expect(db.consentGrants.size).toBe(0);
    });
  });

  // OIDC Back-Channel Logout 1.0 §2.3: the logout endpoint tells the clients the session logged into.
  describe('Logged-in clients', () => {
    it('should record the client in the browser session when a feature identifies the browser sessions', async () => {
      sessionFeatures.list = [identifyingSessions];

      const { stores } = await issue();

      expect(await stores.browserSessionStore.listClients(SESSION_ID)).toEqual([CLIENT_ID]);
    });

    it('should record no client when no feature identifies the browser sessions', async () => {
      sessionFeatures.list = [defineFeature({ id: 'other' })];

      const { db } = await issue();

      expect(db.browserSessionClients.size).toBe(0);
    });

    // A response type a feature answers (the Implicit Flow's id_token token): the handler puts the sid worked out
    // here into the ID Token (Front-Channel Logout 1.0 §3, Back-Channel Logout 1.0 §2.1), and the client is
    // recorded once the handler answers.
    it('should hand the sid of the session to the handler of the response type, and record the client once it answers', async () => {
      sessionFeatures.list = [identifyingSessions];
      const { responseMode, respond } = recordingResponseMode('form_post');

      const { stores } = await issue({
        responseMode,
        transaction: transactionOf({ responseType: 'id_token token', scope: 'openid profile' }),
        client: true,
      });

      expect(jwtClaimsOf(respond.mock.calls[0]?.[1]['id_token'] ?? '')['sid']).toBe(await sessionIdClaimOf(SESSION_ID));
      expect(await stores.browserSessionStore.listClients(SESSION_ID)).toEqual([CLIENT_ID]);
    });

    it('should hand no sid to the handler of the response type and record no client when no feature identifies the browser sessions', async () => {
      sessionFeatures.list = [defineFeature({ id: 'other' })];
      const { responseMode, respond } = recordingResponseMode('form_post');

      const { db } = await issue({
        responseMode,
        transaction: transactionOf({ responseType: 'id_token token', scope: 'openid profile' }),
        client: true,
      });

      expect(jwtClaimsOf(respond.mock.calls[0]?.[1]['id_token'] ?? '')).not.toHaveProperty('sid');
      expect(db.browserSessionClients.size).toBe(0);
    });
  });
  // OpenID Connect Session Management 1.0 §2: a successful authentication response of a browser session carries
  // session_state, and the response sets the browser state cookie the check_session_iframe reads.
  describe('Extras of the features', () => {
    it('should add the parameters of the features to the response and their cookies to the outcome', async () => {
      const { feature } = addingToResponses();
      responseFeatures.list = [feature];

      const { outcome } = await issue();

      expect(authorizationRedirectOf(outcome).params).toEqual({
        session_state: 'hash.salt',
        code: expect.stringMatching(RANDOM_VALUE),
        state: STATE,
        iss: TEST_ISSUER,
      });
      expect(outcome).toMatchObject({ cookies: ['browser_state=value; Path=/'] });
    });

    it('should hand the client, the redirect_uri and the session id of the response to the features', async () => {
      const { feature, handed } = addingToResponses();
      responseFeatures.list = [feature];

      await issue();

      expect(handed).toEqual([{ clientId: CLIENT_ID, redirectUri: REDIRECT_URI, sessionId: SESSION_ID }]);
    });

    it('should add the parameters before the response mode the request asked for encodes the response', async () => {
      const { feature } = addingToResponses();
      responseFeatures.list = [feature];
      const { responseMode, respond } = recordingResponseMode('query.jwt');

      const { db } = await issue({ responseMode });

      expect(respond.mock.calls).toEqual([
        [REDIRECT_URI, { session_state: 'hash.salt', code: [...db.codes.keys()][0], state: STATE }],
      ]);
    });

    it('should hand the extras of the features to the handler of the response type', async () => {
      const { feature } = addingToResponses();
      responseFeatures.list = [feature];
      const { responseMode, respond } = recordingResponseMode('form_post');

      const { outcome } = await issue({
        responseMode,
        transaction: transactionOf({ responseType: 'id_token', scope: 'openid profile' }),
        client: true,
      });

      expect(respond.mock.calls[0]?.[1]).toMatchObject({ session_state: 'hash.salt', state: STATE });
      expect(outcome).toMatchObject({ cookies: ['browser_state=value; Path=/'] });
    });

    it('should add nothing when no feature adds to the responses', async () => {
      const { outcome } = await issue();

      expect(authorizationRedirectOf(outcome).params).not.toHaveProperty('session_state');
      expect(outcome).toMatchObject({ cookies: [] });
    });
  });
});
