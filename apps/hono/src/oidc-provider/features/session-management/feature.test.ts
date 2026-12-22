import { describe, expect, it } from 'vitest';
import { cookieValueOf, signIdToken, signInBrowser } from '../../../test-support/browser-flows.js';
import { formPost, mountRoutes, routesServed, TEST_ISSUER } from '../../../test-support/context.js';
import { createProviderConfig } from '../../config.js';
import { registerClient } from '../../db/memory/clients.js';
import { createEmptyDatabase } from '../../db/memory/database.js';
import { createProviderStores } from '../../db/memory/stores.js';
import { authorizationResponseExtrasOf, discoveryOf, identifiesSessionsOf } from '../feature.js';
import { logoutApproveRoute, logoutRoute } from '../rp-initiated-logout/endpoints/logout/page.js';
import { browserStateOf, overwriteBrowserState, sessionStateResponseOf } from './browser-state.js';
import { CHECK_SESSION_FUNCTIONS } from './check-session-iframe.js';
import { sessionManagement } from './feature.js';

/**
 * The receive() of the script of the check_session_iframe, on a page that
 * reads the cookie and whose provider says every origin is one of the client,
 * and the answers it posts.
 */
function checkSessionIframe(cookie: string) {
  const answers: unknown[] = [];
  class AllowingXMLHttpRequest {
    readyState = 4;
    status = 204;
    onreadystatechange: (() => void) | null = null;
    open() {}
    send() {
      this.onreadystatechange?.();
    }
  }
  const receive = new Function(
    'window',
    'document',
    'XMLHttpRequest',
    `'use strict';\n${CHECK_SESSION_FUNCTIONS}\nreturn receive;`,
  )({ location: { pathname: '/session/check' } }, { cookie }, AllowingXMLHttpRequest) as (event: unknown) => void;
  return {
    ask(data: string) {
      receive({ data, origin: 'https://rp.example.com', source: { postMessage: (answer: unknown) => answers.push(answer) } });
      return answers.at(-1);
    },
  };
}

describe('sessionManagement', () => {
  it('should be the session-management feature, with its route, discovery and the session hooks', () => {
    expect({ ...sessionManagement, routes: routesServed(sessionManagement.routes) }).toEqual({
      id: 'session-management',
      routes: [
        { path: '/session/check', methods: ['GET'] },
        { path: '/session/check/origin', methods: ['GET'] },
      ],
      discovery: sessionManagement.discovery,
      session: { authorizationResponse: sessionStateResponseOf, ended: overwriteBrowserState },
    });
  });

  // OpenID Connect Session Management 1.0 §3.3: check_session_iframe on the issuer.
  it('should advertise the check_session_iframe on the issuer', () => {
    const config = createProviderConfig({ issuer: TEST_ISSUER });

    expect(discoveryOf([sessionManagement], {}, TEST_ISSUER, config)).toEqual({
      check_session_iframe: `${TEST_ISSUER}/session/check`,
    });
  });

  // session_state needs no sid in the ID Tokens and no record of the clients of the session.
  it('should not have the provider identify the browser sessions to the clients', () => {
    expect(identifiesSessionsOf([sessionManagement])).toBe(false);
  });

  // OpenID Connect Session Management 1.0 §2: the hook of the authorization response.
  it('should add session_state and the browser state cookie to the authorization response', async () => {
    const extras = await authorizationResponseExtrasOf([sessionManagement], {
      clientId: 'client-1',
      redirectUri: 'https://rp.example.com/callback',
      sessionId: 'session-1',
    });

    expect(extras).toEqual({
      parameters: { session_state: expect.stringMatching(/^[0-9a-f]{64}\.[A-Za-z0-9_-]{22}$/) },
      cookies: [`oidc_browser_state=${await browserStateOf('session-1')}; Secure; SameSite=None; Path=/`],
    });
  });

  // OpenID Connect Session Management 1.0 §3.2: the iframe answers "unchanged" until the session ends, then "changed".
  it('should have the iframe answer unchanged for the session, then changed once the logout endpoint ended it', async () => {
    const db = createEmptyDatabase();
    await registerClient(db, { clientId: 'client-1', redirectUris: ['https://rp.example.com/callback'] });
    const stores = createProviderStores(db);
    const session = await signInBrowser(stores, 'alice');
    const { parameters, cookies } = await sessionStateResponseOf({
      clientId: 'client-1',
      redirectUri: 'https://rp.example.com/callback',
      sessionId: session.sessionId,
    });
    const message = `client-1 ${parameters.session_state}`;
    const app = mountRoutes([logoutRoute, logoutApproveRoute], { db });

    const before = checkSessionIframe((cookies[0] ?? '').split(';')[0] ?? '').ask(message);
    const response = await app.request(
      formPost('/logout', { id_token_hint: await signIdToken({ subject: 'alice', clientId: 'client-1' }) }, { Cookie: session.cookie }),
    );
    const overwritten = response.headers
      .getSetCookie()
      .map((setCookie) => cookieValueOf(setCookie, 'oidc_browser_state'))
      .find((value) => value !== undefined);
    const after = checkSessionIframe(`oidc_browser_state=${overwritten}`).ask(message);

    expect(before).toBe('unchanged');
    expect(overwritten).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(after).toBe('changed');
  });
});
