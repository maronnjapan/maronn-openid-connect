import { createAuthTransaction, type SigningKeyProvider } from '@maronn-openid-connect/core';
import { NextRequest } from 'next/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_ISSUER, requestTo } from '../../test-support/context';
import { SESSION_COOKIE_NAME, TRANSACTION_COOKIE_NAME } from '../_oidc-provider/cookies';
import { createDatabase, registerClient } from '../_oidc-provider/db';
import { assembledDependencies, edge, resolvers, stores } from '../_oidc-provider/provider';
import { GET, POST } from './route';

// createAuthTransaction() keeps what core does; a test can add members to the
// transaction it makes, as a feature block of the route does.
vi.mock('@maronn-openid-connect/core', async (importOriginal) => {
  const original = await importOriginal<typeof import('@maronn-openid-connect/core')>();
  return { ...original, createAuthTransaction: vi.fn(original.createAuthTransaction) };
});

// provider.ts keeps its clients and stores in the key-value store of db/ (in
// memory for the tests, vitest.config.ts) for the whole file, so every test
// signs in with a browser session of its own.

const CLIENT_ID = 'authorize-route-client';
const REDIRECT_URI = 'https://rp.example.com/callback';
const SUBJECT = 'authorize-route-user';
/**
 * A client of the Implicit Flow that registered ES256 for its ID Tokens
 * (id_token_signed_response_alg), an alg no ID Token signing key of the tests has.
 */
const ES256_IMPLICIT_CLIENT_ID = 'authorize-route-es256-implicit-client';
/** An End-User who has not consented to anything for the client. */
const NEW_SUBJECT = 'authorize-route-new-user';
/** RFC 7636 Appendix B: the S256 code_challenge of its example code_verifier. */
const CODE_CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
/** 2026-01-01T00:00:00Z in Unix seconds. */
const NOW = 1767225600;
const RANDOM_VALUE = /^[A-Za-z0-9_-]{43}$/;

beforeAll(async () => {
  await registerClient(createDatabase(), { clientId: CLIENT_ID, redirectUris: [REDIRECT_URI] });
  await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);
  await registerClient(createDatabase(), {
    clientId: ES256_IMPLICIT_CLIENT_ID,
    redirectUris: [REDIRECT_URI],
    grantTypes: ['implicit'],
    responseTypes: ['id_token'],
    idTokenSignedResponseAlg: 'ES256',
  });
  await stores.consentStore.grant(SUBJECT, ES256_IMPLICIT_CLIENT_ID, ['openid']);
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW * 1000);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** The parameters of an authorization request of the client for openid, with the given ones added or replaced. */
function authorizationParams(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    response_type: 'code',
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    scope: 'openid',
    state: 'state-1',
    code_challenge: CODE_CHALLENGE,
    code_challenge_method: 'S256',
    ...overrides,
  };
}

/** A GET of /authorize with the parameters in the query. */
function authorizeRequest(params: Record<string, string>, init?: RequestInit): NextRequest {
  return new NextRequest(requestTo(`/authorize?${new URLSearchParams(params)}`, init));
}

/** The Cookie header of a browser signed in as the subject with a session of the given ID. */
async function signedIn(sessionId: string, subject: string = SUBJECT): Promise<string> {
  await stores.browserSessionStore.set(sessionId, { subject, authTime: NOW - 30 });
  return `${SESSION_COOKIE_NAME}=${sessionId}`;
}

/**
 * The two ways a signed-in End-User who consented gets the authorization
 * response without a screen (the [authenticate-silently] and [reuse-session]
 * blocks): the name of the way, the parameters it adds to the request, and a
 * session of its own for the test.
 */
function silentFlows(test: string): Array<[string, Record<string, string>, string]> {
  return [
    ['prompt=none', { prompt: 'none' }, `authorize-route-${test}-prompt-none`],
    ['SSO', {}, `authorize-route-${test}-sso`],
  ];
}

/** The ID of the transaction the response sets the cookie of. */
function transactionIdOf(response: Response): string {
  const [cookie = ''] = response.headers.getSetCookie();
  return cookie.split(';')[0]?.slice(`${TRANSACTION_COOKIE_NAME}=`.length) ?? '';
}

/** Make the signing key provider that provider.ts keeps on globalThis fail to load the keys. */
function failToLoadSigningKeys(): void {
  const registry = globalThis as typeof globalThis & { __oidcSigningKeyProvider: SigningKeyProvider };
  vi.spyOn(registry.__oidcSigningKeyProvider, 'getSigningKeys').mockRejectedValue(new Error('the key store is down'));
}

/**
 * Send an authorization request of the client from a browser signed in with the
 * session, for a scope the End-User consented to, and return where the answer
 * redirects to with its parameters.
 */
async function authorizeWithSession(sessionId: string) {
  const response = await GET(authorizeRequest(authorizationParams(), { headers: { Cookie: await signedIn(sessionId) } }));
  const location = new URL(response.headers.get('Location') ?? '');
  return {
    status: response.status,
    target: location.origin + location.pathname,
    params: Object.fromEntries(location.searchParams),
  };
}

describe('/authorize', () => {
  // OIDC Core 1.0 §3.1.2.3: a request that needs the End-User continues on a
  // screen of the OP, which finds the transaction by the cookie and the ID in
  // its URL.
  describe('Screens of the OP', () => {
    it('should redirect to the login screen of the issuer with the transaction cookie', async () => {
      const response = await GET(authorizeRequest(authorizationParams()));

      const transactionId = transactionIdOf(response);
      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe(`${TEST_ISSUER}/login?transaction_id=${transactionId}`);
      expect(response.headers.getSetCookie()).toEqual([
        `${TRANSACTION_COOKIE_NAME}=${transactionId}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`,
      ]);
      expect(await stores.transactionStore.get(transactionId)).toMatchObject({ clientId: CLIENT_ID, redirectUri: REDIRECT_URI, state: 'state-1' });
    });

    // RFC 9700 §2.1 / OIDC Discovery 1.0 §3: the screen URL comes from the
    // configured issuer, so the Host the sender chose cannot pick the origin.
    it('should build the screen URL on the issuer rather than on the host of the request', async () => {
      const response = await GET(
        new NextRequest(`https://attacker.example.net/authorize?${new URLSearchParams(authorizationParams())}`),
      );

      expect(response.headers.get('Location')).toBe(`${TEST_ISSUER}/login?transaction_id=${transactionIdOf(response)}`);
    });

    // OIDC Core 1.0 §3.1.2.1 / §13.2: the authorization endpoint MUST support POST.
    it('should accept the authorization request as a form POST', async () => {
      const response = await POST(
        new NextRequest(requestTo('/authorize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams(authorizationParams({ state: 'state-post' })).toString(),
        })),
      );

      const transactionId = transactionIdOf(response);
      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe(`${TEST_ISSUER}/login?transaction_id=${transactionId}`);
      expect(await stores.transactionStore.get(transactionId)).toMatchObject({ clientId: CLIENT_ID, state: 'state-post' });
    });

    it('should redirect to the consent screen with the transaction cookie when the signed-in End-User has not consented', async () => {
      const cookie = await signedIn('authorize-route-session-consent', NEW_SUBJECT);

      const response = await GET(authorizeRequest(authorizationParams(), { headers: { Cookie: cookie } }));

      const transactionId = transactionIdOf(response);
      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe(`${TEST_ISSUER}/consent?transaction_id=${transactionId}`);
      expect(response.headers.getSetCookie()).toEqual([
        `${TRANSACTION_COOKIE_NAME}=${transactionId}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`,
      ]);
      // The consent screen reads the End-User the session signed in.
      expect(await stores.authSessionStore.get(transactionId)).toEqual({
        subject: NEW_SUBJECT,
        authTime: NOW - 30,
        sessionId: 'authorize-route-session-consent',
      });
    });
  });

  // The SSO block looks the OP session up by the values of the request that
  // endpoints/authorize/request.ts takes out: the Cookie header, and the values
  // customSessionRequestInputOf of provider.ts (edge) takes out for an app
  // that added them to SessionRequestInput.
  describe('Session of the OP', () => {
    it('should look the session up by the Cookie header alone as generated', async () => {
      const lookups: unknown[] = [];
      vi.spyOn(resolvers.sessionResolver, 'resolve').mockImplementation(async (input) => {
        lookups.push(input);
        return null;
      });

      const response = await GET(authorizeRequest(authorizationParams(), { headers: { Cookie: 'session_id=sid-1' } }));

      expect(response.status).toBe(302);
      expect(lookups).toEqual([{ cookie: 'session_id=sid-1' }]);
    });

    it('should look the session up by the values customSessionRequestInputOf takes out of the request and by the Cookie header', async () => {
      const lookups: unknown[] = [];
      vi.spyOn(edge, 'customSessionRequestInputOf').mockImplementation((request) => ({ tenant: request.headers.get('X-Tenant') }));
      vi.spyOn(resolvers.sessionResolver, 'resolve').mockImplementation(async (input) => {
        lookups.push(input);
        return null;
      });

      const response = await GET(
        authorizeRequest(authorizationParams(), { headers: { Cookie: 'session_id=sid-2', 'X-Tenant': 'acme' } }),
      );

      expect(response.status).toBe(302);
      expect(lookups).toEqual([{ tenant: 'acme', cookie: 'session_id=sid-2' }]);
    });
  });

  // OIDC Core 1.0 §3.1.2.3 / §3.1.2.5: a signed-in End-User who consented gets
  // the code without a screen (SSO).
  describe('Authorization response', () => {
    // OIDC Core 1.0 §3.1.3.1: the code carries the request and the OP session to
    // the token endpoint, and nothing else.
    it('should redirect with the code and store it with the request and the session', async () => {
      const answer = await authorizeWithSession('authorize-route-session-1');

      expect(answer).toEqual({
        status: 302,
        target: REDIRECT_URI,
        params: { code: expect.stringMatching(RANDOM_VALUE), state: 'state-1', iss: TEST_ISSUER },
      });
      expect(await stores.authCodeStore.get(answer.params['code'] ?? '')).toEqual({
        code: answer.params['code'],
        grantId: expect.stringMatching(RANDOM_VALUE),
        clientId: CLIENT_ID,
        redirectUri: REDIRECT_URI,
        redirectUriExplicit: true,
        scope: ['openid'],
        subject: SUBJECT,
        used: false,
        expiresAt: NOW + 300,
        authTime: NOW - 30,
        codeChallenge: CODE_CHALLENGE,
        codeChallengeMethod: 'S256',
        sessionId: 'authorize-route-session-1',
      });
    });

    // RFC 9449 §10: the code of a request bound to a key with dpop_jkt carries
    // the key of the transaction to the token endpoint. The dpop feature binds
    // the transaction in a block of its own; this test stands in for that block
    // by adding cnf to the transaction core makes, so that only the code
    // issuance of this route is under test.
    it('should carry the confirmation of a transaction bound to a key into the stored code', async () => {
      const cnf = { jkt: 'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs' };
      const core = await vi.importActual<typeof import('@maronn-openid-connect/core')>('@maronn-openid-connect/core');
      vi.mocked(createAuthTransaction).mockImplementationOnce((request, csrfToken, options) => ({
        ...core.createAuthTransaction(request, csrfToken, options),
        cnf,
      }));

      const answer = await authorizeWithSession('authorize-route-session-2');

      expect(answer).toMatchObject({ status: 302, target: REDIRECT_URI });
      expect(await stores.authCodeStore.get(answer.params['code'] ?? '')).toMatchObject({ clientId: CLIENT_ID, subject: SUBJECT, cnf });
    });

    // RFC 6749 §3.1: a parameter sent without a value is treated as omitted, so
    // the authorization response does not return an empty state.
    it.each(silentFlows('empty-state'))('should leave out state when the request sent it empty, for %s', async (_flow, params, sessionId) => {
      const cookie = await signedIn(sessionId);

      const response = await GET(authorizeRequest(authorizationParams({ ...params, state: '' }), { headers: { Cookie: cookie } }));

      const location = new URL(response.headers.get('Location') ?? '');
      expect(response.status).toBe(302);
      expect(location.origin + location.pathname).toBe(REDIRECT_URI);
      expect(Object.fromEntries(location.searchParams)).toEqual({ code: expect.stringMatching(RANDOM_VALUE), iss: TEST_ISSUER });
    });

    // OAuth 2.0 Form Post Response Mode §2 / Appendix A
    it('should answer response_mode=form_post with the form that posts the code to the client', async () => {
      const cookie = await signedIn('authorize-route-session-form-post');

      const response = await GET(
        authorizeRequest(authorizationParams({ response_mode: 'form_post' }), { headers: { Cookie: cookie } }),
      );

      const html = await response.text();
      expect(response.status).toBe(200);
      expect(response.headers.get('Location')).toBe(null);
      expect(response.headers.get('Content-Type')).toBe('text/html; charset=UTF-8');
      expect(response.headers.get('Cache-Control')).toBe('no-cache, no-store');
      expect(response.headers.get('Pragma')).toBe('no-cache');
      expect(html).toContain(`<form method="post" action="${REDIRECT_URI}">`);
      expect(html).toMatch(/<input type="hidden" name="code" value="[A-Za-z0-9_-]{43}"\/>/);
      expect(html).toContain('<input type="hidden" name="state" value="state-1"/>');
      expect(html).toContain(`<input type="hidden" name="iss" value="${TEST_ISSUER}"/>`);
    });
  });

  describe('Errors', () => {
    // The route takes the dependencies with the signing keys before it reads the request.
    it('should answer 503 server_error without reading the body when the signing keys cannot be loaded', async () => {
      failToLoadSigningKeys();
      const request = new NextRequest(requestTo('/authorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(authorizationParams()).toString(),
      }));

      const response = await POST(request);

      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
      expect(request.bodyUsed).toBe(false);
    });

    // OIDC Core 1.0 §13.2: a POST carries the parameters as a form.
    it('should answer a POST that is not a form with 400 and the OAuth error JSON', async () => {
      const response = await POST(
        new NextRequest(requestTo('/authorize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(authorizationParams()),
        })),
      );

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: 'invalid_request',
        error_description: 'Authorization POST requests must use application/x-www-form-urlencoded',
      });
    });

    // OIDC Core 1.0 §13.2: the parameters of a POST are in its body; one read before the
    // route (here, by the test) cannot be read again.
    it('should answer a form POST whose body cannot be read with 500 and server_error JSON, and store no transaction', async () => {
      const request = new NextRequest(requestTo('/authorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(authorizationParams()).toString(),
      }));
      await request.text();
      const put = vi.spyOn(stores.transactionStore, 'put');

      const response = await POST(request);

      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: 'server_error' });
      expect(put).not.toHaveBeenCalled();
    });

    // RFC 6749 §3.1: request parameters must not be repeated.
    it('should answer a repeated parameter with 400 and the OAuth error JSON', async () => {
      const response = await GET(
        new NextRequest(requestTo(`/authorize?${new URLSearchParams(authorizationParams())}&scope=openid`)),
      );

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'invalid_request', error_description: 'Parameter "scope" must not be repeated' });
    });

    it('should answer a request without client_id with 400 and the OAuth error JSON', async () => {
      const response = await GET(new NextRequest(requestTo('/authorize?response_type=code&scope=openid')));

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: 'invalid_request',
        error_description: 'Missing required parameter: client_id',
      });
    });

    // OIDC Core 1.0 §3.1.2.2: an error that cannot be redirected stays on the OP.
    it('should redirect to the error page of the OP with 303 for an unknown client_id', async () => {
      const response = await GET(authorizeRequest(authorizationParams({ client_id: 'unknown-client' })));

      expect(response.status).toBe(303);
      expect(response.headers.get('Location')).toBe(
        `${TEST_ISSUER}/oidc-error?error=invalid_request&error_description=Unknown+client_id`,
      );
    });

    it('should answer an unknown client_id with the OAuth error JSON when the caller accepts application/json', async () => {
      const response = await GET(
        authorizeRequest(authorizationParams({ client_id: 'unknown-client' }), { headers: { Accept: 'application/json' } }),
      );

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'invalid_request', error_description: 'Unknown client_id' });
    });

    // OIDC Core 1.0 §3.1.2.6: once the redirect_uri is confirmed, the error goes back to the client.
    it('should return login_required to the client with the state and iss for prompt=none without a session', async () => {
      const response = await GET(authorizeRequest(authorizationParams({ prompt: 'none' })));

      const location = new URL(response.headers.get('Location') ?? '');
      expect(response.status).toBe(302);
      expect(location.origin + location.pathname).toBe(REDIRECT_URI);
      expect(Object.fromEntries(location.searchParams)).toEqual({
        error: 'login_required',
        error_description: expect.any(String),
        state: 'state-1',
        iss: TEST_ISSUER,
      });
    });

    // RFC 6749 §3.1: a parameter sent without a value is treated as omitted, so
    // the error response does not return an empty state.
    it('should leave out state when the request sent it empty, for prompt=none without a session', async () => {
      const response = await GET(authorizeRequest(authorizationParams({ prompt: 'none', state: '' })));

      const location = new URL(response.headers.get('Location') ?? '');
      expect(response.status).toBe(302);
      expect(Object.fromEntries(location.searchParams)).toEqual({
        error: 'login_required',
        error_description: expect.any(String),
        iss: TEST_ISSUER,
      });
    });

    it('should answer an unexpected failure with 500 and server_error JSON', async () => {
      vi.spyOn(assembledDependencies.clientResolver, 'findClient').mockRejectedValue(new Error('client database is unavailable'));

      const response = await GET(authorizeRequest(authorizationParams()));

      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: 'server_error' });
    });

    // OIDC Core 1.0 §3.1.2.6: a failure while the code is issued for a request
    // that needs no screen is answered as a failure of any other block is.
    it.each(silentFlows('code-store-failure'))('should answer 500 and server_error JSON when storing the code fails for %s', async (_flow, params, sessionId) => {
      const cookie = await signedIn(sessionId);
      vi.spyOn(stores.authCodeStore, 'set').mockRejectedValueOnce(new Error('code store is unavailable'));

      const response = await GET(authorizeRequest(authorizationParams(params), { headers: { Cookie: cookie } }));

      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: 'server_error' });
    });

    // OIDC Dynamic Client Registration 1.0 §2 / OIDC Core 1.0 §3.2.2.6: without an
    // ID Token signing key of the alg the client registered, the request gets
    // server_error in the fragment, as an error of any block after the
    // redirect_uri is confirmed does.
    it.each(silentFlows('missing-id-token-key'))('should return server_error to the client in the fragment when no ID Token signing key has the alg the client registered for %s', async (_flow, params, sessionId) => {
      const cookie = await signedIn(sessionId);
      const request = authorizeRequest(
        {
          response_type: 'id_token',
          client_id: ES256_IMPLICIT_CLIENT_ID,
          redirect_uri: REDIRECT_URI,
          scope: 'openid',
          state: 'state-1',
          nonce: 'nonce-1',
          ...params,
        },
        { headers: { Cookie: cookie } },
      );

      const response = await GET(request);

      const location = new URL(response.headers.get('Location') ?? '');
      expect(response.status).toBe(302);
      expect(location.origin + location.pathname + location.search).toBe(REDIRECT_URI);
      expect(Object.fromEntries(new URLSearchParams(location.hash.slice(1)))).toEqual({
        error: 'server_error',
        error_description: 'No ID Token signing key registered for alg ES256',
        state: 'state-1',
        iss: TEST_ISSUER,
      });
    });
  });
});
