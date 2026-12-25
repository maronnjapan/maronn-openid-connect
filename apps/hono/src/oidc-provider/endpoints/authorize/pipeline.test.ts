import { describe, expect, it } from 'vitest';
import {
  authorizationParams,
  authorizationRedirectOf,
  authorizePath,
  CLIENT_ID,
  CODE_CHALLENGE,
  idTokenHintFor,
  jwtClaimsOf,
  NONCE,
  REDIRECT_URI,
  registerTestClient,
  signIn,
  STATE,
  SUBJECT,
} from '../../../test-support/authorize.js';
import { providerDependencies, providerRequestTo, TEST_ISSUER } from '../../../test-support/context.js';
import { unsignedJwt } from '../../../test-support/feature-endpoints.js';
import { rs256Key } from '../../../test-support/keys.js';
import { createProviderEdge, type OidcProviderOptions } from '../../app.js';
import { createEmptyDatabase, type MemoryDatabase } from '../../db/memory/database.js';
import { createProviderStores } from '../../db/memory/stores.js';
import { processAuthorizationRequest } from './pipeline.js';

/**
 * The session_state of a successful authentication response (OpenID Connect
 * Session Management 1.0 §2), as the session-management feature of this app
 * makes it: the SHA-256 in hex, a period and the salt.
 */
const SESSION_STATE = /^[0-9a-f]{64}\.[A-Za-z0-9_-]{22}$/;
/** The browser state cookie the session-management feature sets with session_state (Session Management 1.0 §3.2). */
const BROWSER_STATE_COOKIE = /^oidc_browser_state=[A-Za-z0-9_-]{43}; Secure; SameSite=None; Path=\/$/;

/** A database with the test client registered, and stores on it to set up sessions and consent. */
async function providerWithClient() {
  const db = createEmptyDatabase();
  await registerTestClient(db);
  return { db, stores: createProviderStores(db) };
}

/** Run the authorization request through the pipeline as the provider does for GET /authorize. */
async function authorize(
  db: MemoryDatabase,
  params: Record<string, string>,
  input: { cookie?: string; options?: Partial<OidcProviderOptions> } = {},
) {
  const headers: Record<string, string> = input.cookie === undefined ? {} : { Cookie: input.cookie };
  const { deps } = await providerDependencies({ db, options: input.options });
  return processAuthorizationRequest(
    deps,
    providerRequestTo(authorizePath(params), { headers }),
    createProviderEdge(input.options ?? {}),
  );
}

/** The ids of the stored transactions. */
function transactionIdsOf(db: MemoryDatabase): string[] {
  return [...db.transactions.keys()].map((key) => key.slice('auth_txn:'.length));
}

function transactionCookie(transactionId: string): string {
  return `__Host-oidc_txn=${transactionId}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`;
}

/** A database with the test client registered for the response types of the Implicit Flow. */
async function providerWithImplicitClient() {
  const db = createEmptyDatabase();
  await registerTestClient(db, { grantTypes: ['implicit'], responseTypes: ['id_token token', 'id_token'] });
  return { db, stores: createProviderStores(db) };
}

/** The parameters of a valid Implicit Flow request (no PKCE: there is no code), with the given changes. */
function implicitParams(overrides: Record<string, string> = {}): Record<string, string> {
  const { code_challenge: _challenge, code_challenge_method: _method, ...params } = authorizationParams({
    response_type: 'id_token token',
    ...overrides,
  });
  return params;
}

/** A database with the test client registered for the response types of the Hybrid Flow. */
async function providerWithHybridClient() {
  const db = createEmptyDatabase();
  await registerTestClient(db, {
    grantTypes: ['authorization_code', 'implicit'],
    responseTypes: ['code id_token token', 'code id_token', 'code token'],
  });
  return { db, stores: createProviderStores(db) };
}

/** The parameters of a valid Hybrid Flow request (PKCE binds its code), with the given changes. */
function hybridParams(overrides: Record<string, string> = {}): Record<string, string> {
  return authorizationParams({ response_type: 'code id_token token', ...overrides });
}

/** The redirect target and fragment parameters of an authorization response. */
function fragmentRedirectOf(outcome: unknown): { target: string; params: Record<string, string> } {
  const url = new URL((outcome as { response: { location: string } }).response.location);
  return { target: url.origin + url.pathname + url.search, params: Object.fromEntries(new URLSearchParams(url.hash.slice(1))) };
}

describe('processAuthorizationRequest', () => {
  describe('Interactive authentication', () => {
    // OIDC Core 1.0 §3.1.2.3: without a session the End-User authenticates on the login screen.
    it('should store the transaction and continue on the login screen with its cookie when no session is active', async () => {
      const { db } = await providerWithClient();

      const outcome = await authorize(db, authorizationParams());

      const [transactionId] = transactionIdsOf(db);
      expect(outcome).toEqual({ kind: 'login', transactionId, cookies: [transactionCookie(transactionId!)] });
      expect(db.transactions.get('auth_txn:' + transactionId)?.value).toMatchObject({
        clientId: CLIENT_ID,
        redirectUri: REDIRECT_URI,
        redirectUriExplicit: true,
        responseType: 'code',
        scope: 'openid',
        state: STATE,
        nonce: NONCE,
        codeChallenge: CODE_CHALLENGE,
        codeChallengeMethod: 'S256',
      });
    });

    // OIDC Core 1.0 §3.1.2.1: a hint for another End-User does not reuse the session.
    it('should continue on the login screen when id_token_hint names another End-User than the session', async () => {
      const { db, stores } = await providerWithClient();
      const cookie = await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);
      const hint = await idTokenHintFor(await rs256Key(), { sub: 'bob' });

      const outcome = await authorize(db, authorizationParams({ id_token_hint: hint }), { cookie });

      expect(outcome).toEqual({ kind: 'login', transactionId: transactionIdsOf(db)[0], cookies: [transactionCookie(transactionIdsOf(db)[0]!)] });
      expect(db.codes.size).toBe(0);
    });
  });

  // OIDC Core 1.0 §3.1.2.2: a request without the openid scope is not an OpenID Connect
  // request, but may be a valid OAuth 2.0 authorization request (RFC 6749 §4.1).
  describe('OAuth 2.0 request without openid', () => {
    it('should continue on the login screen with the requested scope', async () => {
      const { db } = await providerWithClient();

      const outcome = await authorize(db, authorizationParams({ scope: 'reports.read reports.write' }));

      const [transactionId] = transactionIdsOf(db);
      expect(outcome).toEqual({ kind: 'login', transactionId, cookies: [transactionCookie(transactionId!)] });
      expect(db.transactions.get('auth_txn:' + transactionId)?.value).toMatchObject({
        clientId: CLIENT_ID,
        responseType: 'code',
        scope: 'reports.read reports.write',
      });
    });

    it('should issue a code for SSO with prior consent to the requested scope', async () => {
      const { db, stores } = await providerWithClient();
      const cookie = await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['reports.read']);

      const outcome = await authorize(db, authorizationParams({ scope: 'reports.read' }), { cookie });

      const [code] = [...db.codes.keys()];
      expect(outcome).toMatchObject({
        kind: 'authorization_response',
        response: { method: 'redirect', location: expect.any(String) },
        cookies: [expect.stringMatching(BROWSER_STATE_COOKIE)],
      });
      expect(authorizationRedirectOf(outcome)).toEqual({
        target: REDIRECT_URI,
        params: { session_state: expect.stringMatching(SESSION_STATE), code, state: STATE, iss: TEST_ISSUER },
      });
      expect(db.codes.get(code!)).toMatchObject({ subject: SUBJECT, scope: ['reports.read'] });
    });

    // RFC 6749 §3.3: the provider defines no default scope.
    it('should redirect invalid_scope for a request without scope', async () => {
      const { db } = await providerWithClient();
      const params = authorizationParams();
      delete params['scope'];

      const outcome = await authorize(db, params);

      expect(outcome).toEqual({
        kind: 'authorization_response',
        response: {
          method: 'redirect',
          location:
            `${REDIRECT_URI}?error=invalid_scope` +
            '&error_description=Missing+scope%3A+this+authorization+server+defines+no+default+scope' +
            `&state=${STATE}&iss=${encodeURIComponent(TEST_ISSUER)}`,
        },
      });
      expect(db.transactions.size).toBe(0);
    });

    // OIDC Core 1.0 §3.1.2.1: with requireOpenIdScope the provider answers OpenID Connect requests only.
    it('should redirect invalid_scope when requireOpenIdScope is set', async () => {
      const { db } = await providerWithClient();

      const outcome = await authorize(db, authorizationParams({ scope: 'reports.read' }), {
        options: { config: { requireOpenIdScope: true } },
      });

      expect(outcome).toEqual({
        kind: 'authorization_response',
        response: {
          method: 'redirect',
          location:
            `${REDIRECT_URI}?error=invalid_scope&error_description=scope+must+include+openid` +
            `&state=${STATE}&iss=${encodeURIComponent(TEST_ISSUER)}`,
        },
      });
      expect(db.transactions.size).toBe(0);
    });

    // OIDC Core 1.0 §3.2.2.1: the Implicit Flow is an OpenID Connect flow, so it needs openid.
    it('should redirect invalid_scope in the fragment for an Implicit Flow request without openid', async () => {
      const { db } = await providerWithImplicitClient();

      const outcome = await authorize(db, implicitParams({ scope: 'reports.read' }));

      const { target, params } = fragmentRedirectOf(outcome);
      expect(target).toBe(REDIRECT_URI);
      expect(params).toEqual({
        error: 'invalid_scope',
        error_description: 'scope must include openid',
        state: STATE,
        iss: TEST_ISSUER,
      });
      expect(db.accessTokens.size).toBe(0);
    });

    // OIDC Core 1.0 §3.3.2.1: so is the Hybrid Flow.
    it('should redirect invalid_scope in the fragment for a Hybrid Flow request without openid', async () => {
      const { db } = await providerWithHybridClient();

      const outcome = await authorize(db, hybridParams({ response_type: 'code token', scope: 'reports.read' }));

      const { target, params } = fragmentRedirectOf(outcome);
      expect(target).toBe(REDIRECT_URI);
      expect(params).toEqual({
        error: 'invalid_scope',
        error_description: 'scope must include openid',
        state: STATE,
        iss: TEST_ISSUER,
      });
      expect(db.codes.size).toBe(0);
    });
  });

  // OIDC Core 1.0 §3.1.2.3: an active session is reused instead of the login screen.
  describe('Single Sign-On', () => {
    it('should issue a code when the End-User already consented to the requested scopes', async () => {
      const { db, stores } = await providerWithClient();
      const cookie = await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      const outcome = await authorize(db, authorizationParams(), { cookie });

      // OpenID Connect Session Management 1.0 §2: session_state, and the browser state cookie it is computed with.
      expect(outcome).toMatchObject({
        kind: 'authorization_response',
        response: { method: 'redirect', location: expect.any(String) },
        cookies: [expect.stringMatching(BROWSER_STATE_COOKIE)],
      });
      expect(authorizationRedirectOf(outcome)).toEqual({
        target: REDIRECT_URI,
        params: { session_state: expect.stringMatching(SESSION_STATE), code: [...db.codes.keys()][0], state: STATE, iss: TEST_ISSUER },
      });
      expect(db.transactions.size).toBe(0);
    });

    it('should continue on the consent screen with the transaction cookie when consent is missing', async () => {
      const { db, stores } = await providerWithClient();
      const cookie = await signIn(stores);

      const outcome = await authorize(db, authorizationParams(), { cookie });

      const [transactionId] = transactionIdsOf(db);
      expect(outcome).toEqual({ kind: 'consent', transactionId, cookies: [transactionCookie(transactionId!)] });
      expect(db.authSessions.get(transactionId!)).toMatchObject({ subject: SUBJECT });
    });
  });

  // OIDC Core 1.0 §3.1.2.1
  describe('prompt=none', () => {
    it('should issue a code without interaction for an active session with prior consent', async () => {
      const { db, stores } = await providerWithClient();
      const cookie = await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      const outcome = await authorize(db, authorizationParams({ prompt: 'none' }), { cookie });

      // OpenID Connect Session Management 1.0 §2: session_state, and the browser state cookie it is computed with.
      expect(outcome).toMatchObject({
        kind: 'authorization_response',
        response: { method: 'redirect', location: expect.any(String) },
        cookies: [expect.stringMatching(BROWSER_STATE_COOKIE)],
      });
      expect(authorizationRedirectOf(outcome)).toEqual({
        target: REDIRECT_URI,
        params: { session_state: expect.stringMatching(SESSION_STATE), code: [...db.codes.keys()][0], state: STATE, iss: TEST_ISSUER },
      });
    });

    // OpenID Connect Session Management 1.0 §2: session_state is a MUST in the successful responses and a SHOULD in
    // the error ones. The OP leaves it out of the errors: they also go to browsers that never signed in, which have
    // no browser state to compute it from.
    it('should answer consent_required without session_state and without the browser state cookie for an active session without consent', async () => {
      const { db, stores } = await providerWithClient();
      const cookie = await signIn(stores);

      const outcome = await authorize(db, authorizationParams({ prompt: 'none' }), { cookie });

      expect(outcome).not.toHaveProperty('cookies');
      expect(authorizationRedirectOf(outcome)).toEqual({
        target: REDIRECT_URI,
        params: { error: 'consent_required', error_description: expect.any(String), state: STATE, iss: TEST_ISSUER },
      });
    });

    it('should redirect login_required and keep no transaction when no session is active', async () => {
      const { db } = await providerWithClient();

      const outcome = await authorize(db, authorizationParams({ prompt: 'none' }));

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(authorizationRedirectOf(outcome)).toEqual({
        target: REDIRECT_URI,
        params: {
          error: 'login_required',
          error_description: 'No active session found. Silent authentication failed.',
          state: STATE,
          iss: TEST_ISSUER,
        },
      });
      expect(db.transactions.size).toBe(0);
    });

    // JARM §2.3.1 / §2.1: with response_mode=query.jwt the error members travel in the response JWT.
    it('should answer in the JARM response JWT when the request asks for response_mode=query.jwt', async () => {
      const { db } = await providerWithClient();

      const outcome = await authorize(db, authorizationParams({ prompt: 'none', response_mode: 'query.jwt' }));

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      const { target, params } = authorizationRedirectOf(outcome);
      expect(target).toBe(REDIRECT_URI);
      expect(Object.keys(params)).toEqual(['response']);
      expect(jwtClaimsOf(params['response']!)).toMatchObject({
        error: 'login_required',
        error_description: 'No active session found. Silent authentication failed.',
        state: STATE,
        iss: TEST_ISSUER,
        aud: CLIENT_ID,
      });
    });
  });

  // OAuth 2.0 Form Post Response Mode §2
  describe('response_mode=form_post', () => {
    it('should post the code, state and iss to the redirect_uri for SSO with prior consent', async () => {
      const { db, stores } = await providerWithClient();
      const cookie = await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      const outcome = await authorize(db, authorizationParams({ response_mode: 'form_post' }), { cookie });

      expect(outcome).toEqual({
        kind: 'authorization_response',
        response: {
          method: 'form_post',
          action: REDIRECT_URI,
          fields: { session_state: expect.stringMatching(SESSION_STATE), code: [...db.codes.keys()][0], state: STATE, iss: TEST_ISSUER },
        },
        cookies: [expect.stringMatching(BROWSER_STATE_COOKIE)],
      });
    });

    // RFC 6749 §4.1.2.1: a redirectable error goes back in the same response mode.
    it('should post a validation error to the redirect_uri', async () => {
      const { db } = await providerWithClient();

      const outcome = await authorize(db, authorizationParams({ response_mode: 'form_post', scope: 'profile' }), {
        options: { config: { requireOpenIdScope: true } },
      });

      expect(outcome).toEqual({
        kind: 'authorization_response',
        response: {
          method: 'form_post',
          action: REDIRECT_URI,
          fields: {
            error: 'invalid_scope',
            error_description: 'scope must include openid',
            state: STATE,
            iss: TEST_ISSUER,
          },
        },
      });
    });

    // The response mode is recorded so /consent answers in it (restoreResponseMode()).
    it('should record form_post on the transaction it continues on the login screen with', async () => {
      const { db } = await providerWithClient();

      await authorize(db, authorizationParams({ response_mode: 'form_post' }));

      const [transactionId] = transactionIdsOf(db);
      expect(db.transactions.get('auth_txn:' + transactionId)?.value).toMatchObject({ responseMode: 'form_post' });
    });
  });

  // OIDC Core 1.0 §3.2: the ID Token (and the access token) come from the
  // authorization endpoint, in the fragment (OAuth 2.0 Multiple Response Type
  // Encoding Practices §3 / §5).
  describe('Implicit Flow', () => {
    it('should redirect with the tokens, the state and iss in the fragment for SSO with prior consent', async () => {
      const { db, stores } = await providerWithImplicitClient();
      const cookie = await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      const outcome = await authorize(db, implicitParams(), { cookie });

      expect(outcome).toMatchObject({
        kind: 'authorization_response',
        response: { method: 'redirect', location: expect.any(String) },
        cookies: [expect.stringMatching(BROWSER_STATE_COOKIE)],
      });
      const { target, params } = fragmentRedirectOf(outcome);
      expect(target).toBe(REDIRECT_URI);
      expect(params).toEqual({
        session_state: expect.stringMatching(SESSION_STATE),
        access_token: [...db.accessTokens.keys()][0],
        token_type: 'Bearer',
        expires_in: '3600',
        scope: 'openid',
        id_token: expect.any(String),
        state: STATE,
        iss: TEST_ISSUER,
      });
      expect(jwtClaimsOf(params['id_token']!)).toMatchObject({ sub: SUBJECT, aud: CLIENT_ID, nonce: NONCE });
      expect(db.codes.size).toBe(0);
      expect(db.transactions.size).toBe(0);
    });

    // OIDC Core 1.0 §3.2.2.6: errors go back in the fragment too.
    it('should redirect login_required in the fragment for prompt=none without a session', async () => {
      const { db } = await providerWithImplicitClient();

      const outcome = await authorize(db, implicitParams({ response_type: 'id_token', prompt: 'none' }));

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(fragmentRedirectOf(outcome)).toEqual({
        target: REDIRECT_URI,
        params: {
          error: 'login_required',
          error_description: 'No active session found. Silent authentication failed.',
          state: STATE,
          iss: TEST_ISSUER,
        },
      });
    });

    // The response mode is recorded so /consent answers in it (restoreResponseMode()).
    it('should record the fragment on the transaction it continues on the login screen with', async () => {
      const { db } = await providerWithImplicitClient();

      const outcome = await authorize(db, implicitParams());

      const [transactionId] = transactionIdsOf(db);
      expect(outcome).toEqual({ kind: 'login', transactionId, cookies: [transactionCookie(transactionId!)] });
      const transaction = db.transactions.get('auth_txn:' + transactionId)?.value;
      expect(transaction).toMatchObject({ responseType: 'id_token token', responseMode: 'fragment', nonce: NONCE });
      expect(transaction).not.toHaveProperty('codeChallenge');
    });

    // OAuth 2.0 Form Post Response Mode §2: the tokens are posted when the request asks for it.
    it('should post the ID Token, the state and iss for response_mode=form_post', async () => {
      const { db, stores } = await providerWithImplicitClient();
      const cookie = await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      const outcome = await authorize(db, implicitParams({ response_type: 'id_token', response_mode: 'form_post' }), { cookie });

      expect(outcome).toEqual({
        kind: 'authorization_response',
        response: {
          method: 'form_post',
          action: REDIRECT_URI,
          fields: { session_state: expect.stringMatching(SESSION_STATE), id_token: expect.any(String), state: STATE, iss: TEST_ISSUER },
        },
        cookies: [expect.stringMatching(BROWSER_STATE_COOKIE)],
      });
    });

    // OIDC Core 1.0 §3.2.2.1: nonce is REQUIRED.
    it('should redirect invalid_request in the fragment for a request without nonce and store no transaction', async () => {
      const { db } = await providerWithImplicitClient();
      const { nonce: _nonce, ...params } = implicitParams();

      const redirectOutcome = await authorize(db, params);
      expect(redirectOutcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(fragmentRedirectOf(redirectOutcome).params).toEqual({
        error: 'invalid_request',
        error_description: 'Missing required parameter: nonce',
        state: STATE,
        iss: TEST_ISSUER,
      });
      expect(db.transactions.size).toBe(0);
    });

    // OAuth 2.0 Multiple Response Type Encoding Practices §3 / §5: never the query.
    it('should redirect invalid_request in the fragment for response_mode=query', async () => {
      const { db } = await providerWithImplicitClient();

      const outcome = await authorize(db, implicitParams({ response_mode: 'query' }));

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(fragmentRedirectOf(outcome).params).toEqual({
        error: 'invalid_request',
        error_description: 'response_mode=query must not be used with the Implicit Flow',
        state: STATE,
        iss: TEST_ISSUER,
      });
    });

    // JARM §2.3.1: query.jwt would carry the tokens in the query.
    it('should redirect invalid_request in the fragment for response_mode=query.jwt', async () => {
      const { db } = await providerWithImplicitClient();

      const outcome = await authorize(db, implicitParams({ response_mode: 'query.jwt' }));

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(fragmentRedirectOf(outcome).params).toEqual({
        error: 'invalid_request',
        error_description: 'Unsupported response_mode: query.jwt',
        state: STATE,
        iss: TEST_ISSUER,
      });
    });

    // RFC 6749 §4.2.2.1: a client must be registered for the response type.
    it('should redirect unauthorized_client in the fragment for a client registered only for code', async () => {
      const { db } = await providerWithClient();

      const outcome = await authorize(db, implicitParams({ response_type: 'id_token' }));

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(fragmentRedirectOf(outcome).params).toEqual({
        error: 'unauthorized_client',
        error_description: 'Client is not authorized to use response_type: id_token',
        state: STATE,
        iss: TEST_ISSUER,
      });
    });

    // OIDC Core 1.0 §3.2.2.1 names id_token and id_token token, not token alone.
    it('should redirect unsupported_response_type in the fragment for response_type=token', async () => {
      const { db } = await providerWithImplicitClient();

      const outcome = await authorize(db, implicitParams({ response_type: 'token' }));

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(fragmentRedirectOf(outcome).params).toEqual({
        error: 'unsupported_response_type',
        error_description: 'Unsupported response_type: token',
        state: STATE,
        iss: TEST_ISSUER,
      });
    });
  });

  // OIDC Core 1.0 §3.3: the code comes with the ID Token and/or the access
  // token from the authorization endpoint, in the fragment (OAuth 2.0 Multiple
  // Response Type Encoding Practices §5).
  describe('Hybrid Flow', () => {
    it('should redirect with the code, the tokens, the state and iss in the fragment for SSO with prior consent', async () => {
      const { db, stores } = await providerWithHybridClient();
      const cookie = await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      const outcome = await authorize(db, hybridParams(), { cookie });

      expect(outcome).toMatchObject({
        kind: 'authorization_response',
        response: { method: 'redirect', location: expect.any(String) },
        cookies: [expect.stringMatching(BROWSER_STATE_COOKIE)],
      });
      const { target, params } = fragmentRedirectOf(outcome);
      expect(target).toBe(REDIRECT_URI);
      expect(params).toEqual({
        session_state: expect.stringMatching(SESSION_STATE),
        code: [...db.codes.keys()][0],
        access_token: [...db.accessTokens.keys()][0],
        token_type: 'Bearer',
        expires_in: '3600',
        scope: 'openid',
        id_token: expect.any(String),
        state: STATE,
        iss: TEST_ISSUER,
      });
      expect(jwtClaimsOf(params['id_token']!)).toMatchObject({ sub: SUBJECT, aud: CLIENT_ID, nonce: NONCE, c_hash: expect.any(String) });
      // One grant for the code and the access token (OAuth 2.1 §4.1.2).
      expect([...db.codes.values()][0]).toMatchObject({ grantId: [...db.accessTokens.values()][0]?.grantId, codeChallenge: CODE_CHALLENGE });
      expect(db.transactions.size).toBe(0);
    });

    // OIDC Core 1.0 §3.3.2.6: errors go back in the fragment too.
    it('should redirect login_required in the fragment for prompt=none without a session', async () => {
      const { db } = await providerWithHybridClient();

      const outcome = await authorize(db, hybridParams({ response_type: 'code id_token', prompt: 'none' }));

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(fragmentRedirectOf(outcome)).toEqual({
        target: REDIRECT_URI,
        params: {
          error: 'login_required',
          error_description: 'No active session found. Silent authentication failed.',
          state: STATE,
          iss: TEST_ISSUER,
        },
      });
    });

    // The response mode is recorded so /consent answers in it (restoreResponseMode()).
    it('should record the fragment and the PKCE challenge on the transaction it continues on the login screen with', async () => {
      const { db } = await providerWithHybridClient();

      const outcome = await authorize(db, hybridParams());

      const [transactionId] = transactionIdsOf(db);
      expect(outcome).toEqual({ kind: 'login', transactionId, cookies: [transactionCookie(transactionId!)] });
      expect(db.transactions.get('auth_txn:' + transactionId)?.value).toMatchObject({
        responseType: 'code id_token token',
        responseMode: 'fragment',
        nonce: NONCE,
        codeChallenge: CODE_CHALLENGE,
        codeChallengeMethod: 'S256',
      });
    });

    // OIDC Core 1.0 §3.3.2.11: nonce is REQUIRED when the authorization
    // endpoint returns an ID Token, and stays optional for code token.
    it('should redirect invalid_request in the fragment for code id_token token without nonce and continue code token without nonce', async () => {
      const { db } = await providerWithHybridClient();
      const { nonce: _nonce, ...withoutNonce } = hybridParams();

      const redirectOutcome = await authorize(db, withoutNonce);
      expect(redirectOutcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(fragmentRedirectOf(redirectOutcome).params).toEqual({
        error: 'invalid_request',
        error_description: 'Missing required parameter: nonce',
        state: STATE,
        iss: TEST_ISSUER,
      });
      expect(db.transactions.size).toBe(0);
      expect(await authorize(db, { ...withoutNonce, response_type: 'code token' })).toMatchObject({ kind: 'login' });
    });

    // OAuth 2.0 Multiple Response Type Encoding Practices §5: never the query.
    it('should redirect invalid_request in the fragment for response_mode=query', async () => {
      const { db } = await providerWithHybridClient();

      const outcome = await authorize(db, hybridParams({ response_mode: 'query' }));

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(fragmentRedirectOf(outcome).params).toEqual({
        error: 'invalid_request',
        error_description: 'response_mode=query must not be used with the Hybrid Flow',
        state: STATE,
        iss: TEST_ISSUER,
      });
    });

    // OAuth 2.1 §4.1.1: PKCE binds the code the Hybrid Flow returns.
    it('should redirect invalid_request in the fragment for a request without code_challenge', async () => {
      const { db } = await providerWithHybridClient();
      const { code_challenge: _challenge, code_challenge_method: _method, ...params } = hybridParams();

      const outcome = await authorize(db, params);

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(fragmentRedirectOf(outcome).params).toEqual({
        error: 'invalid_request',
        error_description: 'Missing required parameter: code_challenge',
        state: STATE,
        iss: TEST_ISSUER,
      });
      expect(db.transactions.size).toBe(0);
    });

    // RFC 6749 §4.1.2.1: a client must be registered for the response type.
    it('should redirect unauthorized_client in the fragment for a client registered only for code', async () => {
      const { db } = await providerWithClient();

      const outcome = await authorize(db, hybridParams({ response_type: 'code id_token' }));

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(fragmentRedirectOf(outcome).params).toEqual({
        error: 'unauthorized_client',
        error_description: 'Client is not authorized to use response_type: code id_token',
        state: STATE,
        iss: TEST_ISSUER,
      });
    });
  });

  // OAuth 2.0 Multiple Response Type Encoding Practices §2.1
  describe('response_mode=fragment', () => {
    it('should redirect the code, the state and iss in the fragment when the request asks for it', async () => {
      const { db, stores } = await providerWithClient();
      const cookie = await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      const outcome = await authorize(db, authorizationParams({ response_mode: 'fragment' }), { cookie });

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(fragmentRedirectOf(outcome)).toEqual({
        target: REDIRECT_URI,
        params: { session_state: expect.stringMatching(SESSION_STATE), code: [...db.codes.keys()][0], state: STATE, iss: TEST_ISSUER },
      });
    });
  });

  // OIDC Core 1.0 §6.3.3: the parameters of a Request Object supersede those
  // of the query, and response_mode (§3.1.2.1) is one of them. The response
  // mode features read the parameters the pipeline assembled from both.
  describe('response_mode in the Request Object', () => {
    /** Accept the unsigned Request Objects of these tests (alg none, OIDC Core 1.0 §6.1). */
    const options = { config: { allowUnsignedRequestObject: true } };

    const LOGIN_REQUIRED = {
      error: 'login_required',
      error_description: 'No active session found. Silent authentication failed.',
      state: STATE,
      iss: TEST_ISSUER,
    };

    it('should post login_required when only the request object asks for form_post', async () => {
      const { db } = await providerWithClient();
      const request = unsignedJwt({ client_id: CLIENT_ID, response_type: 'code', response_mode: 'form_post' });

      const outcome = await authorize(db, authorizationParams({ prompt: 'none', request }), { options });

      expect(outcome).toEqual({
        kind: 'authorization_response',
        response: { method: 'form_post', action: REDIRECT_URI, fields: LOGIN_REQUIRED },
      });
    });

    it('should post the code in the response_mode of the request object rather than the one of the query', async () => {
      const { db, stores } = await providerWithClient();
      const cookie = await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);
      const request = unsignedJwt({ client_id: CLIENT_ID, response_type: 'code', response_mode: 'form_post' });

      const outcome = await authorize(db, authorizationParams({ response_mode: 'fragment', request }), { cookie, options });

      expect(outcome).toEqual({
        kind: 'authorization_response',
        response: {
          method: 'form_post',
          action: REDIRECT_URI,
          fields: { session_state: expect.stringMatching(SESSION_STATE), code: [...db.codes.keys()][0], state: STATE, iss: TEST_ISSUER },
        },
        cookies: [expect.stringMatching(BROWSER_STATE_COOKIE)],
      });
    });

    // The response mode is recorded so /consent answers in it (restoreResponseMode()).
    it('should record the response_mode of the request object on the transaction it continues on the login screen with', async () => {
      const { db } = await providerWithClient();
      const request = unsignedJwt({ client_id: CLIENT_ID, response_type: 'code', response_mode: 'form_post' });

      await authorize(db, authorizationParams({ request }), { options });

      const [transactionId] = transactionIdsOf(db);
      expect(db.transactions.get('auth_txn:' + transactionId)?.value).toMatchObject({ responseMode: 'form_post' });
    });

    // OIDC Core 1.0 §6.1: the response_type of a Request Object must match the
    // one of the query. The mismatch is found after the response mode is set.
    it('should post the error of a response_type that differs from the query in the response_mode of the request object', async () => {
      const { db } = await providerWithClient();
      const request = unsignedJwt({ client_id: CLIENT_ID, response_type: 'code id_token', response_mode: 'form_post' });

      const outcome = await authorize(db, authorizationParams({ request }), { options });

      expect(outcome).toEqual({
        kind: 'authorization_response',
        response: {
          method: 'form_post',
          action: REDIRECT_URI,
          fields: {
            error: 'invalid_request',
            error_description: 'request object response_type does not match the request',
            state: STATE,
            iss: TEST_ISSUER,
          },
        },
      });
    });

    // JARM §2.3.1 / §2.1: query.jwt in the Request Object, as any other response_mode.
    it('should answer in the JARM response JWT when only the request object asks for query.jwt', async () => {
      const { db } = await providerWithClient();
      const request = unsignedJwt({ client_id: CLIENT_ID, response_type: 'code', response_mode: 'query.jwt' });

      const outcome = await authorize(db, authorizationParams({ prompt: 'none', request }), { options });

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      const { target, params } = authorizationRedirectOf(outcome);
      expect(target).toBe(REDIRECT_URI);
      expect(Object.keys(params)).toEqual(['response']);
      expect(jwtClaimsOf(params['response']!)).toMatchObject({ ...LOGIN_REQUIRED, aud: CLIENT_ID });
    });

    // OAuth 2.0 Form Post Response Mode §2: form_post rather than the fragment, the default of id_token.
    it('should post an error of the Implicit Flow when only the request object asks for form_post', async () => {
      const { db } = await providerWithImplicitClient();
      const request = unsignedJwt({ client_id: CLIENT_ID, response_type: 'id_token', response_mode: 'form_post' });

      const outcome = await authorize(db, implicitParams({ response_type: 'id_token', prompt: 'none', request }), { options });

      expect(outcome).toEqual({
        kind: 'authorization_response',
        response: { method: 'form_post', action: REDIRECT_URI, fields: LOGIN_REQUIRED },
      });
    });

    it('should redirect in the fragment when the request object asks for it over form_post in the query', async () => {
      const { db } = await providerWithClient();
      const request = unsignedJwt({ client_id: CLIENT_ID, response_type: 'code', response_mode: 'fragment' });

      const outcome = await authorize(db, authorizationParams({ prompt: 'none', response_mode: 'form_post', request }), { options });

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(fragmentRedirectOf(outcome)).toEqual({ target: REDIRECT_URI, params: LOGIN_REQUIRED });
    });
  });

  describe('Errors', () => {
    it('should answer bad_request for a request without client_id', async () => {
      const { db } = await providerWithClient();
      const params = authorizationParams();
      delete params['client_id'];

      expect(await authorize(db, params)).toEqual({
        kind: 'bad_request',
        error: 'invalid_request',
        errorDescription: 'Missing required parameter: client_id',
      });
    });

    // OIDC Core 1.0 §3.1.2.2: without a trusted redirect_uri the error stays on the OP.
    it('should keep an unknown client_id on the OP', async () => {
      const { db } = await providerWithClient();

      expect(await authorize(db, authorizationParams({ client_id: 'unknown-client' }))).toEqual({
        kind: 'error',
        error: 'invalid_request',
        errorDescription: 'Unknown client_id',
      });
    });

    // OIDC Core 1.0 §3.1.2.2 / RFC 6749 §4.1.2.1: never redirect to an unregistered URI.
    it('should keep an unregistered redirect_uri on the OP instead of redirecting to it', async () => {
      const { db } = await providerWithClient();

      expect(await authorize(db, authorizationParams({ redirect_uri: 'https://attacker.example.com/callback' }))).toEqual({
        kind: 'error',
        error: 'invalid_request',
        errorDescription: 'redirect_uri not registered',
      });
    });

    // RFC 6749 §4.1.2.1 / RFC 9207 §2: once redirect_uri is verified, errors go back to the client.
    it('should redirect a validation error to the client with state and iss and store no transaction', async () => {
      const { db } = await providerWithClient();
      const params = authorizationParams();
      delete params['code_challenge'];
      delete params['code_challenge_method'];

      const outcome = await authorize(db, params);

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(authorizationRedirectOf(outcome)).toEqual({
        target: REDIRECT_URI,
        params: {
          error: 'invalid_request',
          error_description: 'Missing required parameter: code_challenge',
          state: STATE,
          iss: TEST_ISSUER,
        },
      });
      expect(db.transactions.size).toBe(0);
    });

    // OIDC Core 1.0 §6.3.2 / §3.1.2.6: the OP cannot trust the redirect_uri or
    // the response_mode of a Request Object it cannot verify, so the error stays
    // on the OP, whatever response_mode the query asks for.
    it('should keep a request object it cannot verify on the OP instead of answering in the response_mode it asks for', async () => {
      const { db } = await providerWithClient();
      const request = unsignedJwt({ client_id: CLIENT_ID, response_type: 'code', response_mode: 'form_post' });

      expect(await authorize(db, authorizationParams({ response_mode: 'form_post', request }))).toEqual({
        kind: 'error',
        error: 'invalid_request_object',
        errorDescription: 'unsigned request object (alg=none) is not supported',
      });
    });

    it('should answer server_error when a step fails with an unexpected error', async () => {
      const { db } = await providerWithClient();
      const clientResolver = {
        async findClient(): Promise<null> {
          throw new Error('client database is unavailable');
        },
      };

      expect(await authorize(db, authorizationParams(), { options: { clientResolver } })).toEqual({ kind: 'server_error' });
    });
  });
});
