import { describe, expect, it, vi } from 'vitest';
import {
  authorizationParams,
  authorizationRedirectOf,
  authorizePath,
  CLIENT_ID,
  CODE_CHALLENGE,
  defaultEdge,
  idTokenHintFor,
  jwtClaimsOf,
  NONCE,
  REDIRECT_URI,
  registerTestClient,
  SESSION_ID,
  signIn,
  STATE,
  SUBJECT,
} from '../../../test-support/authorize.js';
import { formPost, providerDependencies, requestTo, TEST_ISSUER } from '../../../test-support/context.js';
import { rs256Key } from '../../../test-support/keys.js';
import type { OidcProviderOptions } from '../../app.js';
import { createEmptyDatabase, type MemoryDatabase } from '../../db/memory/database.js';
import { createProviderStores } from '../../db/memory/stores.js';
import type { ProviderEdge } from '../../edge.js';
import { createStoreResolvers } from '../../resolvers.js';
import type { CustomSessionRequestInput, ProviderSessionResolver, SessionRequestInput } from '../../session.js';
import type { ProviderStores } from '../../store.js';
import { processAuthorizationRequest } from './pipeline.js';

/** A database with the test client registered, and stores on it to set up sessions and consent. */
async function providerWithClient() {
  const db = createEmptyDatabase();
  await registerTestClient(db);
  return { db, stores: createProviderStores(db) };
}

/** Run the authorization request through the pipeline as the provider does for GET /authorize, with the default edge unless one is given. */
async function authorize(
  db: MemoryDatabase,
  params: Record<string, string>,
  input: { cookie?: string; options?: Partial<OidcProviderOptions>; edge?: ProviderEdge } = {},
) {
  const headers: Record<string, string> = input.cookie === undefined ? {} : { Cookie: input.cookie };
  const { deps } = await providerDependencies({ db, options: input.options });
  return processAuthorizationRequest(deps, requestTo(authorizePath(params), { headers }), input.edge ?? defaultEdge());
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

/**
 * The request as prompt=none and as a plain request, the two ways a signed-in End-User
 * who consented gets the authorization response without a screen
 * (authenticate-silently and reuse-session), each with the name of the way.
 */
function silentFlows(params: Record<string, string>): Array<[string, Record<string, string>]> {
  return [
    ['prompt=none', { ...params, prompt: 'none' }],
    ['SSO', params],
  ];
}

/** A session resolver that looks the browser session up as the default one does (resolvers.ts), and the inputs it was given, in order. */
function recordingSessionResolver(stores: ProviderStores): { sessionResolver: ProviderSessionResolver; inputs: SessionRequestInput[] } {
  const inputs: SessionRequestInput[] = [];
  const storeSessionResolver = createStoreResolvers(stores).sessionResolver;
  return {
    sessionResolver: {
      resolve(input) {
        inputs.push(input);
        return storeSessionResolver.resolve(input);
      },
    },
    inputs,
  };
}

/** An edge whose customSessionRequestInputOf returns the values, as the edge of an app that added them to SessionRequestInput does. */
function edgeReturning(values: CustomSessionRequestInput & Record<string, string>): ProviderEdge {
  return { customSessionRequestInputOf: () => values };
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

    // OIDC Core 1.0 §3.1.2.1: the Authorization Endpoint supports POST too, with the
    // parameters form-serialized in the body (§13.2).
    it('should store the transaction of a form POST and continue on the login screen with its cookie, as for GET', async () => {
      const { db } = await providerWithClient();
      const { deps } = await providerDependencies({ db });

      const outcome = await processAuthorizationRequest(deps, formPost('/authorize', authorizationParams()), defaultEdge());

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
      expect(outcome).toEqual({
        kind: 'authorization_response',
        response: { method: 'redirect', location: `${REDIRECT_URI}?code=${code}&state=${STATE}&iss=${encodeURIComponent(TEST_ISSUER)}` },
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

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(authorizationRedirectOf(outcome)).toEqual({
        target: REDIRECT_URI,
        params: { code: [...db.codes.keys()][0], state: STATE, iss: TEST_ISSUER },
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

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(authorizationRedirectOf(outcome)).toEqual({
        target: REDIRECT_URI,
        params: { code: [...db.codes.keys()][0], state: STATE, iss: TEST_ISSUER },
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

  // The session steps (prompt=none and SSO) look the OP session up by the values the edge
  // takes out of the request (SessionRequestInput of session.ts): what the app's
  // customSessionRequestInputOf takes out, and the Cookie header, which it cannot replace.
  describe('Session lookup', () => {
    const lookups: Array<[string, Record<string, string>]> = [
      ['prompt=none', authorizationParams({ prompt: 'none' })],
      ['SSO', authorizationParams()],
    ];

    it.each(lookups)('should hand the session resolver the values the edge takes out of the request with the Cookie header for %s', async (_flow, params) => {
      const { db, stores } = await providerWithClient();
      const cookie = await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);
      const { sessionResolver, inputs } = recordingSessionResolver(stores);

      await authorize(db, params, { cookie, options: { sessionResolver }, edge: edgeReturning({ tenant: 'acme' }) });

      expect(inputs).toEqual([{ tenant: 'acme', cookie }]);
      expect([...db.codes.values()]).toMatchObject([{ subject: SUBJECT, sessionId: SESSION_ID }]);
    });

    it.each(lookups)('should hand the session resolver the Cookie header, not a cookie the edge returns, for %s', async (_flow, params) => {
      const { db, stores } = await providerWithClient();
      const cookie = await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);
      const { sessionResolver, inputs } = recordingSessionResolver(stores);

      await authorize(db, params, { cookie, options: { sessionResolver }, edge: edgeReturning({ cookie: 'session_id=forged' }) });

      expect(inputs).toEqual([{ cookie }]);
      expect([...db.codes.values()]).toMatchObject([{ subject: SUBJECT, sessionId: SESSION_ID }]);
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
          fields: { code: [...db.codes.keys()][0], state: STATE, iss: TEST_ISSUER },
        },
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

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      const { target, params } = fragmentRedirectOf(outcome);
      expect(target).toBe(REDIRECT_URI);
      expect(params).toEqual({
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

    // OIDC Dynamic Client Registration 1.0 §2 / OIDC Core 1.0 §3.2.2.6: when no ID
    // Token signing key has the alg the client registered, the request gets
    // server_error in the fragment, as an error of any step after the
    // redirect_uri is confirmed does.
    it.each(silentFlows(implicitParams({ response_type: 'id_token' })))('should redirect server_error in the fragment when no ID Token signing key has the alg the client registered for %s', async (_flow, params) => {
      const db = createEmptyDatabase();
      await registerTestClient(db, { grantTypes: ['implicit'], responseTypes: ['id_token'], idTokenSignedResponseAlg: 'ES256' });
      const stores = createProviderStores(db);
      const cookie = await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);

      const outcome = await authorize(db, params, { cookie });

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      expect(fragmentRedirectOf(outcome)).toEqual({
        target: REDIRECT_URI,
        params: {
          error: 'server_error',
          error_description: 'No ID Token signing key registered for alg ES256',
          state: STATE,
          iss: TEST_ISSUER,
        },
      });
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
          fields: { id_token: expect.any(String), state: STATE, iss: TEST_ISSUER },
        },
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

      expect(outcome).toMatchObject({ kind: 'authorization_response', response: { method: 'redirect', location: expect.any(String) } });
      const { target, params } = fragmentRedirectOf(outcome);
      expect(target).toBe(REDIRECT_URI);
      expect(params).toEqual({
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
        params: { code: [...db.codes.keys()][0], state: STATE, iss: TEST_ISSUER },
      });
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

    it('should answer server_error when a step fails with an unexpected error', async () => {
      const { db } = await providerWithClient();
      const clientResolver = {
        async findClient(): Promise<null> {
          throw new Error('client database is unavailable');
        },
      };

      expect(await authorize(db, authorizationParams(), { options: { clientResolver } })).toEqual({ kind: 'server_error' });
    });

    // OIDC Core 1.0 §3.1.2.6: a failure while the code is issued for a request that
    // needs no screen ends in respond-error, as a failure of any other step does.
    it.each(silentFlows(authorizationParams()))('should answer server_error when storing the code fails with an unexpected error for %s', async (_flow, params) => {
      const { db, stores } = await providerWithClient();
      const cookie = await signIn(stores);
      await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);
      const { deps } = await providerDependencies({ db });
      vi.spyOn(deps.authCodeStore, 'set').mockRejectedValueOnce(new Error('code store is unavailable'));

      const outcome = await processAuthorizationRequest(deps, requestTo(authorizePath(params), { headers: { Cookie: cookie } }), defaultEdge());

      expect(outcome).toEqual({ kind: 'server_error' });
      expect(db.codes.size).toBe(0);
    });

    // OIDC Core 1.0 §13.2: the parameters of a POST are in its body; one read before the
    // endpoint (here, by the test) cannot be read again.
    it('should answer server_error for a POST whose body cannot be read and store no transaction', async () => {
      const { db } = await providerWithClient();
      const { deps } = await providerDependencies({ db });
      const request = formPost('/authorize', authorizationParams());
      await request.text();

      expect(await processAuthorizationRequest(deps, request, defaultEdge())).toEqual({ kind: 'server_error' });
      expect(db.transactions.size).toBe(0);
    });
  });
});
