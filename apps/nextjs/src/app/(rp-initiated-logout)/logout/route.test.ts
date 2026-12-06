import { buildIdTokenPayload, generateIdToken, type SigningKeyProvider } from '@maronn-openid-connect/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestTo } from '../../../test-support/context';
import { providerDependencies } from '../../../test-support/dependencies';
import { buildClearedSessionCookie, buildSessionCookie } from '../../_oidc-provider/cookies';
import { rpInitiatedLogoutConfig } from '../../_oidc-provider/features/rp-initiated-logout/config';
import { LOGOUT_CONFIRMATION_COOKIE, parseLogoutConfirmation } from '../../_oidc-provider/features/rp-initiated-logout/cookies';
import { config, stores } from '../../_oidc-provider/provider';
import { GET, POST } from './route';

// provider.ts keeps its stores in the key-value store of db/ (in memory for
// the tests, vitest.config.ts) for the whole file, so every test signs a
// browser in with a session of its own.

const CLIENT_ID = 'logout-route-client';
const POST_LOGOUT_REDIRECT_URI = 'https://rp.example.com/bye';

afterEach(() => {
  vi.restoreAllMocks();
  delete rpInitiatedLogoutConfig.postLogoutRedirectUris[CLIENT_ID];
});

/** Make the signing key provider that provider.ts keeps on globalThis fail to load the keys. */
function failToLoadSigningKeys(): void {
  const registry = globalThis as typeof globalThis & { __oidcSigningKeyProvider: SigningKeyProvider };
  vi.spyOn(registry.__oidcSigningKeyProvider, 'getSigningKeys').mockRejectedValue(new Error('the key store is down'));
}

/** Put an OP session for subject into the store, and return its id with the Cookie header of the browser that holds it. */
async function signInBrowser(subject: string): Promise<{ sessionId: string; cookie: string }> {
  const sessionId = 'logout-session-' + crypto.randomUUID();
  await stores.browserSessionStore.set(sessionId, { subject, authTime: Math.floor(Date.now() / 1000) - 30 });
  return { sessionId, cookie: buildSessionCookie(sessionId).split(';')[0] ?? '' };
}

/** An ID Token of the client for subject, signed with the ID Token key of provider.ts, to send as the id_token_hint. */
async function idTokenHint(subject: string): Promise<string> {
  const [key] = (await providerDependencies()).idTokenSigningKeys;
  const payload = buildIdTokenPayload({ issuer: config.issuer, subject, clientId: CLIENT_ID, scope: ['openid'], expiresIn: 3600 });
  return generateIdToken({ payload, privateKey: key.privateKey, keyId: key.keyId });
}

/** The parameters of an end_session request of the client, with a hint for subject and a redirect back to the registered URI. */
async function endSessionParameters(subject: string): Promise<URLSearchParams> {
  rpInitiatedLogoutConfig.postLogoutRedirectUris[CLIENT_ID] = [POST_LOGOUT_REDIRECT_URI];
  return new URLSearchParams({
    id_token_hint: await idTokenHint(subject),
    post_logout_redirect_uri: POST_LOGOUT_REDIRECT_URI,
    state: 'xyz 1',
  });
}

/** A POST of the form fields to /logout, from the browser that sends cookie. */
function logoutForm(fields: URLSearchParams, cookie: string, path = '/logout'): Request {
  return requestTo(path, {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: fields,
  });
}

/** The csrf_token of the confirmation form a response renders. */
function csrfTokenOf(html: string): string | undefined {
  return /name="csrf_token" value="([^"]*)"/.exec(html)?.[1];
}

describe('GET', () => {
  // RP-Initiated Logout 1.0 §2: a valid hint for the End-User of the current session logs out at once.
  it('should end the session of a valid hint and show the completed screen with the cleared session cookie', async () => {
    const { sessionId, cookie } = await signInBrowser('alice');

    const response = await GET(requestTo(`/logout?id_token_hint=${await idTokenHint('alice')}`, { headers: { Cookie: cookie } }));

    expect({
      status: response.status,
      contentType: response.headers.get('Content-Type'),
      cacheControl: response.headers.get('Cache-Control'),
      setCookies: response.headers.getSetCookie(),
    }).toEqual({
      status: 200,
      contentType: 'text/html; charset=UTF-8',
      cacheControl: 'no-store',
      setCookies: [buildClearedSessionCookie()],
    });
    expect(await response.text()).toContain('<h1>Logged out</h1>');
    expect(await stores.browserSessionStore.get(sessionId)).toBeUndefined();
  });

  // RP-Initiated Logout 1.0 §3: back to the registered post_logout_redirect_uri, with state.
  it('should redirect 302 to the registered post_logout_redirect_uri with state and the cleared session cookie', async () => {
    const { sessionId, cookie } = await signInBrowser('alice');

    const response = await GET(requestTo(`/logout?${await endSessionParameters('alice')}`, { headers: { Cookie: cookie } }));

    expect({
      status: response.status,
      location: response.headers.get('Location'),
      setCookies: response.headers.getSetCookie(),
    }).toEqual({
      status: 302,
      location: 'https://rp.example.com/bye?state=xyz+1',
      setCookies: [buildClearedSessionCookie()],
    });
    expect(await stores.browserSessionStore.get(sessionId)).toBeUndefined();
  });

  // RP-Initiated Logout 1.0 §2 MUST: without a valid hint, ask the End-User first.
  it('should ask for confirmation without a hint, pairing the confirmation cookie with the csrf_token of the form, and keep the session', async () => {
    const { sessionId, cookie } = await signInBrowser('alice');

    const response = await GET(requestTo('/logout', { headers: { Cookie: cookie } }));
    const [setCookie = ''] = response.headers.getSetCookie();

    expect({ status: response.status, cacheControl: response.headers.get('Cache-Control') }).toEqual({ status: 200, cacheControl: 'no-store' });
    expect(setCookie.startsWith(`${LOGOUT_CONFIRMATION_COOKIE}=`)).toBe(true);
    expect(parseLogoutConfirmation(setCookie.split(';')[0] ?? null)).toEqual({
      csrfSecret: csrfTokenOf(await response.text()),
      redirectTo: null,
    });
    expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: 'alice' });
  });

  // Like the other endpoints of every framework, the endpoint stops when the signing keys cannot be loaded.
  it('should answer 503 server_error for a hint and keep the session when the signing keys cannot be loaded', async () => {
    const { sessionId, cookie } = await signInBrowser('alice');
    const hint = await idTokenHint('alice');
    failToLoadSigningKeys();

    const response = await GET(requestTo(`/logout?id_token_hint=${hint}`, { headers: { Cookie: cookie } }));

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
    expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: 'alice' });
  });

  // The endpoint stops before anything else, even where no key is used: a request without a hint gets no confirmation screen.
  it('should answer 503 server_error without a confirmation cookie when there is no hint and the signing keys cannot be loaded', async () => {
    const { sessionId, cookie } = await signInBrowser('alice');
    failToLoadSigningKeys();

    const response = await GET(requestTo('/logout', { headers: { Cookie: cookie } }));

    expect({ status: response.status, setCookies: response.headers.getSetCookie() }).toEqual({ status: 503, setCookies: [] });
    expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
    expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: 'alice' });
  });
});

describe('POST', () => {
  // RP-Initiated Logout 1.0 §2: the OP takes the same parameters as a form POST.
  it('should take the parameters from the form and redirect like GET', async () => {
    const { sessionId, cookie } = await signInBrowser('alice');

    const response = await POST(logoutForm(await endSessionParameters('alice'), cookie));

    expect({
      status: response.status,
      location: response.headers.get('Location'),
      setCookies: response.headers.getSetCookie(),
    }).toEqual({
      status: 302,
      location: 'https://rp.example.com/bye?state=xyz+1',
      setCookies: [buildClearedSessionCookie()],
    });
    expect(await stores.browserSessionStore.get(sessionId)).toBeUndefined();
  });

  it('should read the parameters of a POST from its form only, asking for confirmation for a hint in the query', async () => {
    const { sessionId, cookie } = await signInBrowser('alice');

    const response = await POST(logoutForm(new URLSearchParams(), cookie, `/logout?id_token_hint=${await idTokenHint('alice')}`));

    expect(csrfTokenOf(await response.text())).toBeDefined();
    expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: 'alice' });
  });

  it('should answer 503 server_error without reading the form when the signing keys cannot be loaded', async () => {
    const { sessionId, cookie } = await signInBrowser('alice');
    const request = logoutForm(await endSessionParameters('alice'), cookie);
    failToLoadSigningKeys();

    const response = await POST(request);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
    expect(request.bodyUsed).toBe(false);
    expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: 'alice' });
  });
});
