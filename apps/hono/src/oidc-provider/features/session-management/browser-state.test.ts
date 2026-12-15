import { computeSessionState } from '@maronn-openid-connect/experimental/session-management';
import { describe, expect, it } from 'vitest';
import {
  browserStateOf,
  buildBrowserStateCookie,
  overwriteBrowserState,
  sessionStateResponseOf,
} from './browser-state.js';

const BROWSER_STATE_COOKIE = /^oidc_browser_state=[A-Za-z0-9_-]{43}; Secure; SameSite=None; Path=\/$/;

/** The SHA-256 of the text in base64url without padding, by crypto.subtle. */
async function base64UrlSha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Buffer.from(digest).toString('base64url');
}

describe('browserStateOf', () => {
  it('should be the SHA-256 of the session id with the browser-state prefix, in base64url', async () => {
    expect(await browserStateOf('session-1')).toBe(await base64UrlSha256('browser-state:session-1'));
  });

  it('should give the same value for the same session id', async () => {
    expect(await browserStateOf('session-1')).toBe(await browserStateOf('session-1'));
  });

  // OpenID Connect Session Management 1.0 §3.2: a cookie scripts read holds neither the session id nor the sid.
  it('should differ from the session id and from the sid of the session', async () => {
    const browserState = await browserStateOf('session-1');

    expect(browserState).not.toBe('session-1');
    expect(browserState).not.toBe(await base64UrlSha256('sid:session-1'));
  });
});

describe('buildBrowserStateCookie', () => {
  // OpenID Connect Session Management 1.0 §3.2: the script of the iframe on the page of another site reads the cookie.
  it('should build a cookie scripts can read on every site, without HttpOnly or Max-Age', () => {
    expect(buildBrowserStateCookie('state-1')).toBe('oidc_browser_state=state-1; Secure; SameSite=None; Path=/');
  });
});

describe('sessionStateResponseOf', () => {
  // OpenID Connect Session Management 1.0 §2: session_state over client_id, the origin of the redirect_uri, the browser state and a salt.
  it('should add session_state for the client, the origin of the redirect_uri and the browser state of the session', async () => {
    const extras = await sessionStateResponseOf({
      clientId: 'client-1',
      redirectUri: 'https://rp.example.com:8443/callback?tenant=a',
      sessionId: 'session-1',
    });
    const sessionState = extras.parameters.session_state ?? '';
    const salt = sessionState.split('.')[1] ?? '';

    expect(sessionState).toMatch(/^[0-9a-f]{64}\.[A-Za-z0-9_-]{22}$/);
    expect(sessionState).toBe(
      await computeSessionState({
        clientId: 'client-1',
        origin: 'https://rp.example.com:8443',
        browserState: await browserStateOf('session-1'),
        salt,
      }),
    );
  });

  // OpenID Connect Session Management 1.0 §3.2: the iframe computes session_state with the value of the cookie.
  it('should set the browser state of the session in the cookie', async () => {
    const extras = await sessionStateResponseOf({ clientId: 'client-1', redirectUri: 'https://rp.example.com/callback', sessionId: 'session-1' });

    expect(extras.cookies).toEqual([buildBrowserStateCookie(await browserStateOf('session-1'))]);
  });

  it('should salt every response with a new value', async () => {
    const input = { clientId: 'client-1', redirectUri: 'https://rp.example.com/callback', sessionId: 'session-1' };

    const first = await sessionStateResponseOf(input);
    const second = await sessionStateResponseOf(input);

    expect(first.parameters.session_state).not.toBe(second.parameters.session_state);
  });

  it('should compute with the origin null for a redirect_uri of a scheme that has no origin', async () => {
    const extras = await sessionStateResponseOf({ clientId: 'client-1', redirectUri: 'com.example.app:/callback', sessionId: 'session-1' });
    const salt = extras.parameters.session_state?.split('.')[1] ?? '';

    expect(extras.parameters.session_state).toBe(
      await computeSessionState({ clientId: 'client-1', origin: 'null', browserState: await browserStateOf('session-1'), salt }),
    );
  });
});

describe('overwriteBrowserState', () => {
  // OpenID Connect Session Management 1.0 §3.2 / §5.1: the iframe answers "changed", not "error", after a logout.
  it('should overwrite the browser state cookie with a value rather than delete it', async () => {
    const result = await overwriteBrowserState();

    expect(result).toEqual({ cookies: [expect.stringMatching(BROWSER_STATE_COOKIE)] });
  });

  it('should write a new random value every time', async () => {
    const first = await overwriteBrowserState();
    const second = await overwriteBrowserState();

    expect(first.cookies).not.toEqual(second.cookies);
  });
});
