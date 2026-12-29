/** @jsxImportSource hono/jsx */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cookieHeaderOf, signIdToken, signInBrowser } from '../../../../../test-support/browser-flows.js';
import { formPost, mountRoutes, requestTo } from '../../../../../test-support/context.js';
import { registerClient } from '../../../../db/memory/clients.js';
import { createEmptyDatabase } from '../../../../db/memory/database.js';
import { createProviderStores } from '../../../../db/memory/stores.js';
import type { Feature } from '../../../feature.js';
import { logoutApproveRoute, logoutRoute, renderLogoutNotificationPage } from './page.js';
import { defaultViews } from '../../../../views.js';

// The features the ended session is handed to (session-end.ts): a test puts
// its own into this list, which stands for features/enabled.ts.
const enabled = vi.hoisted(() => ({ features: [] as Feature[] }));
vi.mock('../../../enabled.js', () => ({ features: enabled.features }));

/** A feature that has the logout page open the given front-channel logout URIs for every ended session. */
function frontchannelFeature(frontchannelLogoutUris: string[]): Feature {
  return { id: 'frontchannel-test', session: { ended: async () => ({ frontchannelLogoutUris }) } };
}

/**
 * The logout screens, and a browser with alice's OP session. rp-client is
 * registered with the given post-logout redirect URIs, by default
 * https://rp.example.com/bye (RP-Initiated Logout 1.0 §3.1).
 */
async function logoutApp(postLogoutRedirectUris: string[] = ['https://rp.example.com/bye']) {
  const db = createEmptyDatabase();
  await registerClient(db, {
    clientId: 'rp-client',
    redirectUris: ['https://rp.example.com/callback'],
    postLogoutRedirectUris,
  });
  const stores = createProviderStores(db);
  const session = await signInBrowser(stores, 'alice');
  return { app: mountRoutes([logoutRoute, logoutApproveRoute], { db }), stores, session };
}

/** A GET /logout with alice's valid hint and the post_logout_redirect_uri, from the browser of the session cookie. */
async function hintedLogout(app: Awaited<ReturnType<typeof logoutApp>>['app'], cookie: string, postLogoutRedirectUri: string) {
  const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client' });
  const query = new URLSearchParams({ id_token_hint: idTokenHint, post_logout_redirect_uri: postLogoutRedirectUri, state: 's1' });
  return app.request(requestTo(`/logout?${query}`, { headers: { Cookie: cookie } }));
}

/** The hidden csrf_token of a rendered form. */
function csrfTokenOf(html: string): string {
  return /name="csrf_token" value="([^"]*)"/.exec(html)?.[1] ?? '';
}

describe('logoutRoute', () => {
  afterEach(() => {
    enabled.features.splice(0);
  });

  // RP-Initiated Logout 1.0 §2: without a valid hint the End-User is asked first.
  it('should answer GET without a hint with the confirmation screen and its cookie, keeping the session', async () => {
    const { app, stores, session } = await logoutApp();

    const response = await app.request(requestTo('/logout', { headers: { Cookie: session.cookie } }));
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html).toContain('<form method="post" action="/logout/approve">');
    expect(response.headers.getSetCookie()).toEqual([
      `oidc_logout_confirm=${csrfTokenOf(html)}.; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`,
    ]);
    expect(await stores.browserSessionStore.get(session.sessionId)).toMatchObject({ subject: 'alice' });
  });

  // RP-Initiated Logout 1.0 §2: the OP MUST support POST with a form body as well.
  it('should log out at once on a POST with a valid hint of the session user', async () => {
    const { app, stores, session } = await logoutApp();
    const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client' });

    const response = await app.request(formPost('/logout', { id_token_hint: idTokenHint }, { Cookie: session.cookie }));

    expect(response.status).toBe(200);
    expect(await response.text()).toContain('<h1>Logged out</h1>');
    expect(response.headers.getSetCookie()).toEqual(['session_id=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0']);
    expect(await stores.browserSessionStore.get(session.sessionId)).toBeUndefined();
  });

  // RP-Initiated Logout 1.0 §3.
  it('should answer 302 to the registered post_logout_redirect_uri with state', async () => {
    const { app, session } = await logoutApp();

    const response = await hintedLogout(app, session.cookie, 'https://rp.example.com/bye');

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('https://rp.example.com/bye?state=s1');
  });

  // OIDC Front-Channel Logout 1.0 §3 / RP-Initiated Logout 1.0 §3: the RP's logout URIs load in iframes before
  // the browser goes to the post_logout_redirect_uri; a 302 would leave before the iframes load. The conformance
  // suite's browser (HtmlUnit) lowercases the URL of a meta refresh or a Refresh header, which changes the state.
  it('should answer a page that opens the front-channel logout URIs in iframes and then goes to the redirect target by script', async () => {
    enabled.features.push(frontchannelFeature(['https://rp.example.com/frontchannel?iss=op&sid=s', 'https://rp2.example.com/"fc"<']));
    const { app, stores, session } = await logoutApp();

    const response = await hintedLogout(app, session.cookie, 'https://rp.example.com/bye');
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toMatch(/^text\/html/);
    expect(response.headers.get('Location')).toBeNull();
    expect(response.headers.get('Refresh')).toBeNull();
    expect(response.headers.get('Content-Security-Policy')).toBeNull();
    expect(response.headers.get('X-Frame-Options')).toBeNull();
    expect(response.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(response.headers.getSetCookie()).toEqual(['session_id=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0']);
    expect(html.match(/<iframe /g)).toHaveLength(2);
    expect(html).toContain('src="https://rp.example.com/frontchannel?iss=op&amp;sid=s"');
    expect(html).toContain('src="https://rp2.example.com/&quot;fc&quot;&lt;"');
    expect(html).toContain("window.addEventListener('load', go);");
    expect(html).toContain('window.location.replace("https://rp.example.com/bye?state=s1")');
    expect(html).toContain('<noscript><p><a href="https://rp.example.com/bye?state=s1">Continue</a></p></noscript>');
    expect(html).not.toMatch(/http-equiv|type="submit"/i);
    expect(await stores.browserSessionStore.get(session.sessionId)).toBeUndefined();
  });

  it('should answer the logged-out page with the front-channel logout iframes and no script when there is no redirect target', async () => {
    enabled.features.push(frontchannelFeature(['https://rp.example.com/frontchannel']));
    const { app, session } = await logoutApp();
    const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client' });

    const response = await app.request(formPost('/logout', { id_token_hint: idTokenHint }, { Cookie: session.cookie }));
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html).toContain('<h1>Logged out</h1>');
    expect(html).toContain('You have been logged out.');
    expect(html).toContain('src="https://rp.example.com/frontchannel"');
    expect(html).not.toMatch(/<script|type="submit"/);
  });

  // OAuth 2.0 Security BCP / RFC 8252 §8.5: a statically registered post_logout_redirect_uri is never checked
  // (only POST /register checks it), and a javascript: target in the script or the link would run in the OP's origin.
  it('should answer the logged-out page with the front-channel logout iframes, never going to a javascript: redirect target', async () => {
    enabled.features.push(frontchannelFeature(['https://rp.example.com/frontchannel']));
    const { app, stores, session } = await logoutApp(['javascript:alert(document.domain)//']);

    const response = await hintedLogout(app, session.cookie, 'javascript:alert(document.domain)//');
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('Location')).toBeNull();
    expect(html).toContain('<h1>Logged out</h1>');
    expect(html).toContain('src="https://rp.example.com/frontchannel"');
    expect(html).not.toContain('location.replace');
    expect(html).not.toContain('href=');
    expect(html).not.toContain('javascript:');
    expect(await stores.browserSessionStore.get(session.sessionId)).toBeUndefined();
  });

  // RP-Initiated Logout 1.0 §3 MUST NOT redirect to an unregistered value; §4 leaves the OP to ask the End-User.
  it.each([
    ['an unregistered post_logout_redirect_uri', 'https://rp.example.com/other'],
    ['a registered post_logout_redirect_uri with a query added', 'https://rp.example.com/bye?foo=bar'],
  ])('should ask for confirmation for %s and show the logged-out page after the approval, never redirecting to it', async (_name, uri) => {
    const { app, stores, session } = await logoutApp();

    const confirmation = await hintedLogout(app, session.cookie, uri);
    const confirmationHtml = await confirmation.text();
    const sessionBeforeApproval = await stores.browserSessionStore.get(session.sessionId);
    const response = await app.request(
      formPost('/logout/approve', { csrf_token: csrfTokenOf(confirmationHtml) }, {
        Cookie: `${session.cookie}; ${cookieHeaderOf(confirmation.headers.getSetCookie())}`,
      }),
    );
    const html = await response.text();

    expect(confirmation.status).toBe(200);
    expect(confirmationHtml).toContain('<h1>Error</h1><p>invalid_request</p><p>post_logout_redirect_uri is not registered</p>');
    expect(confirmationHtml).toContain('<form method="post" action="/logout/approve">');
    expect(sessionBeforeApproval).toMatchObject({ subject: 'alice' });
    expect(response.status).toBe(200);
    expect(response.headers.get('Location')).toBeNull();
    expect(html).toContain('<h1>Logged out</h1>');
    expect(html).not.toContain('rp.example.com');
    expect(await stores.browserSessionStore.get(session.sessionId)).toBeUndefined();
  });

  it('should answer a forged approval with 400 and the error page, keeping the session', async () => {
    const { app, stores, session } = await logoutApp();

    const response = await app.request(formPost('/logout/approve', { csrf_token: 'forged' }, { Cookie: session.cookie }));

    expect(response.status).toBe(400);
    expect(await response.text()).toContain('<p>Invalid logout confirmation</p>');
    expect(await stores.browserSessionStore.get(session.sessionId)).toMatchObject({ subject: 'alice' });
  });

  it('should log out once the browser approves the confirmation screen it was shown', async () => {
    const { app, stores, session } = await logoutApp();
    const confirmation = await app.request(requestTo('/logout', { headers: { Cookie: session.cookie } }));
    const confirmationCookie = cookieHeaderOf(confirmation.headers.getSetCookie());

    const response = await app.request(
      formPost('/logout/approve', { csrf_token: csrfTokenOf(await confirmation.text()) }, {
        Cookie: `${session.cookie}; ${confirmationCookie}`,
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toContain('<h1>Logged out</h1>');
    expect(response.headers.getSetCookie()).toEqual([
      'session_id=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0',
      'oidc_logout_confirm=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0',
    ]);
    expect(await stores.browserSessionStore.get(session.sessionId)).toBeUndefined();
  });
});

describe('renderLogoutNotificationPage', () => {
  // The page can answer GET /logout?id_token_hint=..., so its URL can carry one RP's ID Token. Under a referrer
  // policy that sends the full URL cross-origin, the iframes would hand it to the other RPs, and the script to the
  // redirect target. The header holds for a view the app replaced too.
  it.each([
    ['the default view', defaultViews],
    ['a view the app replaced', { ...defaultViews, logoutNotificationPage: () => <p>custom</p> }],
  ])('should answer with Referrer-Policy: no-referrer for %s', async (_name, views) => {
    const response = await renderLogoutNotificationPage(views, {
      frontchannelLogoutUris: ['https://rp2.example.com/frontchannel'],
      redirectTo: 'https://rp.example.com/bye?state=s1',
    });

    expect(response.status).toBe(200);
    expect(response.headers['Referrer-Policy']).toBe('no-referrer');
    expect(response.headers['Content-Type']).toMatch(/^text\/html/);
  });
});
