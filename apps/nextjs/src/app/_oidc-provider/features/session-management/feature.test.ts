import { describe, expect, it } from 'vitest';
import { providerDependencies, TEST_ISSUER } from '../../../../test-support/context';
import { createProviderConfig } from '../../config';
import { authorizationResponseExtrasOf, discoveryOf, identifiesSessionsOf, sessionEndedOf } from '../feature';
import { browserStateOf, overwriteBrowserState, sessionStateResponseOf } from './browser-state';
import { CHECK_SESSION_FUNCTIONS } from './check-session-iframe';
import { sessionManagement } from './feature';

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

/** The name=value pair of a Set-Cookie value, as a browser sends it back. */
function pairOf(setCookie: string | undefined): string {
  return (setCookie ?? '').split(';')[0] ?? '';
}

describe('sessionManagement', () => {
  // The routes of the check_session_iframe are the route handlers of app/(session-management)/session/check.
  it('should be the session-management feature, with discovery and the session hooks', () => {
    expect(sessionManagement).toEqual({
      id: 'session-management',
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
  it('should have the iframe answer unchanged for the session, then changed once the session ended', async () => {
    const { parameters, cookies } = await sessionStateResponseOf({
      clientId: 'client-1',
      redirectUri: 'https://rp.example.com/callback',
      sessionId: 'session-1',
    });
    const message = `client-1 ${parameters.session_state}`;
    const { deps } = await providerDependencies();

    const before = checkSessionIframe(pairOf(cookies[0])).ask(message);
    const ended = await sessionEndedOf([sessionManagement], deps, {
      sessionId: 'session-1',
      sid: 'sid-1',
      subject: 'alice',
      clientIds: ['client-1'],
    });
    const after = checkSessionIframe(pairOf(ended.cookies[0])).ask(message);

    expect(before).toBe('unchanged');
    expect(ended.cookies).toEqual([expect.stringMatching(/^oidc_browser_state=[A-Za-z0-9_-]{43}; Secure; SameSite=None; Path=\/$/)]);
    expect(after).toBe('changed');
  });
});
