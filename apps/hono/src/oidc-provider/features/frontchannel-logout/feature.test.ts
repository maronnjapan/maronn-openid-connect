import { describe, expect, it } from 'vitest';
import { signIdToken, signInBrowser } from '../../../test-support/browser-flows.js';
import { formPost, mountRoutes, providerDependencies, requestTo, TEST_ISSUER } from '../../../test-support/context.js';
import { createProviderConfig } from '../../config.js';
import { registerClient } from '../../db/memory/clients.js';
import { createEmptyDatabase } from '../../db/memory/database.js';
import { createProviderStores } from '../../db/memory/stores.js';
import { sessionIdClaimOf } from '../../session.js';
import { discoveryOf, identifiesSessionsOf, type SessionEndedInput } from '../feature.js';
import { logoutApproveRoute, logoutRoute } from '../rp-initiated-logout/endpoints/logout/page.js';
import { frontchannelLogout } from './feature.js';

const FRONTCHANNEL_LOGOUT_URI = 'https://rp.example.com/frontchannel_logout?tenant=a';

/** The src attributes of the iframes of a page, with the &amp; of the attribute values read back as &. */
function iframeSourcesOf(html: string): string[] {
  return [...html.matchAll(/<iframe hidden="" src="([^"]*)"/g)].map((match) => (match[1] ?? '').replaceAll('&amp;', '&'));
}

/**
 * The logout screens on a database with rp-client, which registered a front-channel logout URI and
 * https://rp.example.com/bye as its post_logout_redirect_uri, and a browser with alice's OP session that logged into
 * rp-client.
 */
async function logoutAppWithFrontchannelClient() {
  const db = createEmptyDatabase();
  await registerClient(db, {
    clientId: 'rp-client',
    redirectUris: ['https://rp.example.com/callback'],
    postLogoutRedirectUris: ['https://rp.example.com/bye'],
    frontchannelLogoutUri: FRONTCHANNEL_LOGOUT_URI,
  });
  const stores = createProviderStores(db);
  const session = await signInBrowser(stores, 'alice');
  await stores.browserSessionStore.addClient(session.sessionId, 'rp-client');
  return { app: mountRoutes([logoutRoute, logoutApproveRoute], { db }), stores, session };
}

describe('frontchannelLogout', () => {
  it('should be the frontchannel-logout feature, with discovery and the session hooks only', () => {
    expect(frontchannelLogout).toEqual({
      id: 'frontchannel-logout',
      discovery: frontchannelLogout.discovery,
      session: { identifiesSessions: true, ended: frontchannelLogout.session.ended },
    });
  });

  // Front-Channel Logout 1.0 §3: both members true; sid joins claims_supported (OIDC Discovery 1.0 §3).
  it('should advertise front-channel logout with iss and sid, and add sid to the claims of the provider', () => {
    const config = createProviderConfig({ issuer: TEST_ISSUER });

    expect(discoveryOf([frontchannelLogout], { claims_supported: ['sub', 'iss'] }, TEST_ISSUER, config)).toEqual({
      claims_supported: ['sub', 'iss', 'sid'],
      frontchannel_logout_supported: true,
      frontchannel_logout_session_supported: true,
    });
  });

  // Front-Channel Logout 1.0 §3: the ID Tokens carry sid and the sessions record their clients.
  it('should have the provider identify the browser sessions to the clients', () => {
    expect(identifiesSessionsOf([frontchannelLogout])).toBe(true);
  });

  // Front-Channel Logout 1.0 §2: the hook returns the logout URIs with iss and sid, and no cookie.
  it('should return the logout URIs of the clients of the ended session, with iss and sid', async () => {
    const db = createEmptyDatabase();
    await registerClient(db, {
      clientId: 'rp-client',
      redirectUris: ['https://rp.example.com/callback'],
      frontchannelLogoutUri: FRONTCHANNEL_LOGOUT_URI,
    });
    const { deps } = await providerDependencies({ db });

    // What session-end.ts hands every session.ended hook.
    const input: SessionEndedInput = { sessionId: 'session-1', sid: 'sid-1', subject: 'alice', clientIds: ['rp-client'] };

    const result = await frontchannelLogout.session.ended(deps, input);

    expect(result).toEqual({
      frontchannelLogoutUris: [`${FRONTCHANNEL_LOGOUT_URI}&iss=${encodeURIComponent(TEST_ISSUER)}&sid=sid-1`],
    });
  });

  // Front-Channel Logout 1.0 §3 / RP-Initiated Logout 1.0 §3: the logout page opens the logout URI of the client of
  // the ended session in an iframe, with the iss of the provider and the sid of the ID Tokens of the session, then
  // goes to the post_logout_redirect_uri by script.
  it('should answer the logout endpoint with a page that opens the logout URI of the client of the session with iss and sid', async () => {
    const { app, stores, session } = await logoutAppWithFrontchannelClient();
    const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client' });
    const query = new URLSearchParams({ id_token_hint: idTokenHint, post_logout_redirect_uri: 'https://rp.example.com/bye', state: 's1' });

    const response = await app.request(requestTo(`/logout?${query}`, { headers: { Cookie: session.cookie } }));
    const html = await response.text();
    const [source] = iframeSourcesOf(html);
    const params = new URL(source ?? 'https://invalid.example').searchParams;

    expect(response.status).toBe(200);
    expect(response.headers.get('Location')).toBeNull();
    expect(iframeSourcesOf(html)).toHaveLength(1);
    expect(source?.startsWith(`${FRONTCHANNEL_LOGOUT_URI}&`)).toBe(true);
    expect([params.get('tenant'), params.get('iss'), params.get('sid')]).toEqual([
      'a',
      TEST_ISSUER,
      await sessionIdClaimOf(session.sessionId),
    ]);
    expect(html).toContain('window.location.replace("https://rp.example.com/bye?state=s1")');
    expect(await stores.browserSessionStore.get(session.sessionId)).toBeUndefined();
  });

  // Front-Channel Logout 1.0 §3: without a post_logout_redirect_uri the page says the End-User is logged out and
  // still opens the logout URI.
  it('should answer the logged-out page with the iframe when the logout has no redirect target', async () => {
    const { app, session } = await logoutAppWithFrontchannelClient();
    const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client' });

    const response = await app.request(formPost('/logout', { id_token_hint: idTokenHint }, { Cookie: session.cookie }));
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html).toContain('<h1>Logged out</h1>');
    expect(iframeSourcesOf(html)).toEqual([
      `${FRONTCHANNEL_LOGOUT_URI}&iss=${encodeURIComponent(TEST_ISSUER)}&sid=${await sessionIdClaimOf(session.sessionId)}`,
    ]);
  });

  // A session that did not log into a client of a front-channel logout URI keeps the 302 of RP-Initiated Logout.
  it('should redirect at once when no client of the session registered a logout URI', async () => {
    const { app, stores, session } = await logoutAppWithFrontchannelClient();
    const other = await signInBrowser(stores, 'alice');
    const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client' });
    const query = new URLSearchParams({ id_token_hint: idTokenHint, post_logout_redirect_uri: 'https://rp.example.com/bye', state: 's1' });

    const response = await app.request(requestTo(`/logout?${query}`, { headers: { Cookie: other.cookie } }));

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('https://rp.example.com/bye?state=s1');
    expect(await stores.browserSessionStore.get(session.sessionId)).toMatchObject({ subject: 'alice' });
  });
});
