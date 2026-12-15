import { createAuthTransaction } from '@maronn-openid-connect/core';
import { NextRequest } from 'next/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_ISSUER, requestTo } from '../../test-support/context';
import { decodeJwt, unsignedJwt } from '../../test-support/jwt';
import { SESSION_COOKIE_NAME } from '../_oidc-provider/cookies';
import { createDatabase, registerClient } from '../_oidc-provider/db';
import { options, stores } from '../_oidc-provider/provider';
import { createStoreResolvers } from '../_oidc-provider/resolvers';
import { GET } from './route';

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
/** RFC 7636 Appendix B: the S256 code_challenge of its example code_verifier. */
const CODE_CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
/** 2026-01-01T00:00:00Z in Unix seconds. */
const NOW = 1767225600;
const RANDOM_VALUE = /^[A-Za-z0-9_-]{43}$/;
/** session_state as the session-management feature of this app makes it (OpenID Connect Session Management 1.0 §2). */
const SESSION_STATE = /^[0-9a-f]{64}\.[A-Za-z0-9_-]{22}$/;
/** The browser state cookie the session-management feature sets with session_state (Session Management 1.0 §3.2). */
const BROWSER_STATE_COOKIE = /^oidc_browser_state=[A-Za-z0-9_-]{43}; Secure; SameSite=None; Path=\/$/;

beforeAll(async () => {
  await registerClient(createDatabase(), { clientId: CLIENT_ID, redirectUris: [REDIRECT_URI] });
  await stores.consentStore.grant(SUBJECT, CLIENT_ID, ['openid']);
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW * 1000);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete options.sessionResolver;
});

/**
 * Make provider.ts look the browser session up through a spy over the default
 * session resolver (the sessionResolver option), until the test ends, and
 * return the spy.
 */
function spyOnSessionResolver() {
  const { sessionResolver } = createStoreResolvers(stores);
  const resolve = vi.fn(sessionResolver.resolve.bind(sessionResolver));
  options.sessionResolver = { ...sessionResolver, resolve };
  return resolve;
}

/**
 * Send an authorization request of the client from a browser signed in with the
 * session, for a scope the End-User consented to, and return where the answer
 * redirects to with its parameters.
 */
async function authorizeWithSession(sessionId: string) {
  await stores.browserSessionStore.set(sessionId, { subject: SUBJECT, authTime: NOW - 30 });
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    scope: 'openid',
    state: 'state-1',
    code_challenge: CODE_CHALLENGE,
    code_challenge_method: 'S256',
  });
  const response = await GET(new NextRequest(requestTo(`/authorize?${query}`, {
    headers: { Cookie: `${SESSION_COOKIE_NAME}=${sessionId}` },
  })));
  const location = new URL(response.headers.get('Location') ?? '');
  return {
    status: response.status,
    target: location.origin + location.pathname,
    params: Object.fromEntries(location.searchParams),
    cookies: response.headers.getSetCookie(),
  };
}

/** The query of an authorization request of the client, with the given changes. */
function authorizationQuery(overrides: Record<string, string> = {}): URLSearchParams {
  return new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    scope: 'openid',
    state: 'state-1',
    code_challenge: CODE_CHALLENGE,
    code_challenge_method: 'S256',
    ...overrides,
  });
}

/** The status, and the action and fields of the form, of a form_post answer (formPostPage() of html.ts). */
async function formPostOf(response: Response) {
  const html = await response.text();
  const unescape = (value: string) =>
    value.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const action = /<form method="post" action="([^"]*)">/.exec(html)?.[1];
  const fields = Object.fromEntries(
    [...html.matchAll(/<input type="hidden" name="([^"]*)" value="([^"]*)"\/>/g)].map(([, name = '', value = '']) => [
      unescape(name),
      unescape(value),
    ]),
  );
  return { status: response.status, action: action === undefined ? undefined : unescape(action), fields };
}

describe('GET /authorize', () => {
  // OIDC Core 1.0 §3.1.2.3 / §3.1.2.5: a signed-in End-User who consented gets
  // the code without a screen (SSO).
  describe('Code of a request that needs no screen', () => {
    // OIDC Core 1.0 §3.1.3.1: the code carries the request and the OP session to
    // the token endpoint, and nothing else.
    it('should redirect with the code and store it with the request and the session', async () => {
      const answer = await authorizeWithSession('authorize-route-session-1');

      // OpenID Connect Session Management 1.0 §2: session_state, and the browser state cookie it is computed with.
      expect(answer).toEqual({
        status: 302,
        target: REDIRECT_URI,
        params: {
          session_state: expect.stringMatching(SESSION_STATE),
          code: expect.stringMatching(RANDOM_VALUE),
          state: 'state-1',
          iss: TEST_ISSUER,
        },
        cookies: [expect.stringMatching(BROWSER_STATE_COOKIE)],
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
  });

  // OIDC Core 1.0 §6.3.3: the parameters of a Request Object supersede those
  // of the query, and response_mode (§3.1.2.1) is one of them. The blocks of
  // the response mode features read the parameters the route assembled from both.
  // OIDC Core 1.0 §3.1.2.1 / §3.1.2.3: the route looks the browser session up
  // with the values it took out of the request (SessionRequestInput,
  // session.ts), never with the request itself.
  describe('Session resolver', () => {
    it('should hand the session resolver the Cookie header of the request for SSO', async () => {
      const resolve = spyOnSessionResolver();

      await authorizeWithSession('authorize-route-session-sso');

      expect(resolve.mock.calls).toEqual([[{ cookie: `${SESSION_COOKIE_NAME}=authorize-route-session-sso` }]]);
    });

    it('should hand the session resolver the Cookie header of the request for prompt=none', async () => {
      await stores.browserSessionStore.set('authorize-route-session-none', { subject: SUBJECT, authTime: NOW - 30 });
      const resolve = spyOnSessionResolver();

      const response = await GET(new NextRequest(requestTo(`/authorize?${authorizationQuery({ prompt: 'none' })}`, {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=authorize-route-session-none; other=1` },
      })));

      expect([response.status, resolve.mock.calls]).toEqual([
        302,
        [[{ cookie: `${SESSION_COOKIE_NAME}=authorize-route-session-none; other=1` }]],
      ]);
    });

    it('should hand the session resolver a null cookie for a request without a Cookie header', async () => {
      const resolve = spyOnSessionResolver();

      await GET(new NextRequest(requestTo(`/authorize?${authorizationQuery()}`)));

      expect(resolve.mock.calls).toEqual([[{ cookie: null }]]);
    });
  });

  describe('response_mode in the Request Object', () => {
    // The settings provider.ts builds the config of every request from.
    const settings = options.config!;

    afterEach(() => {
      delete settings.allowUnsignedRequestObject;
    });

    const LOGIN_REQUIRED = {
      error: 'login_required',
      error_description: 'No active session found. Silent authentication failed.',
      state: 'state-1',
      iss: TEST_ISSUER,
    };

    it('should post login_required when only the request object asks for form_post', async () => {
      settings.allowUnsignedRequestObject = true;
      const request = unsignedJwt({ client_id: CLIENT_ID, response_type: 'code', response_mode: 'form_post' });

      const response = await GET(new NextRequest(requestTo(`/authorize?${authorizationQuery({ prompt: 'none', request })}`)));

      expect(await formPostOf(response)).toEqual({ status: 200, action: REDIRECT_URI, fields: LOGIN_REQUIRED });
    });

    // JARM §2.3.1 / §2.1: query.jwt in the Request Object, as any other response_mode.
    it('should answer in the JARM response JWT when only the request object asks for query.jwt', async () => {
      settings.allowUnsignedRequestObject = true;
      const request = unsignedJwt({ client_id: CLIENT_ID, response_type: 'code', response_mode: 'query.jwt' });

      const response = await GET(new NextRequest(requestTo(`/authorize?${authorizationQuery({ prompt: 'none', request })}`)));

      const location = new URL(response.headers.get('Location') ?? '');
      expect(response.status).toBe(302);
      expect(location.origin + location.pathname).toBe(REDIRECT_URI);
      expect([...location.searchParams.keys()]).toEqual(['response']);
      expect(decodeJwt(location.searchParams.get('response') ?? '').payload).toMatchObject({ ...LOGIN_REQUIRED, aud: CLIENT_ID });
    });

    // OIDC Core 1.0 §6.3.2 / §3.1.2.6: the OP cannot trust the redirect_uri or
    // the response_mode of a Request Object it cannot verify, so the error stays
    // on the OP, whatever response_mode the query asks for.
    it('should keep a request object it cannot verify on the OP instead of answering in the response_mode it asks for', async () => {
      settings.allowUnsignedRequestObject = false;
      const request = unsignedJwt({ client_id: CLIENT_ID, response_type: 'code', response_mode: 'form_post' });

      const response = await GET(new NextRequest(requestTo(`/authorize?${authorizationQuery({ response_mode: 'form_post', request })}`, {
        headers: { Accept: 'application/json' },
      })));

      expect({ status: response.status, body: await response.json() }).toEqual({
        status: 400,
        body: { error: 'invalid_request_object', error_description: 'unsigned request object (alg=none) is not supported' },
      });
    });
  });
});
