import type { SigningKeyProvider } from '@maronn-openid-connect/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestTo } from '../../../../test-support/context';
import { buildClearedSessionCookie, buildSessionCookie } from '../../../_oidc-provider/cookies';
import {
  buildClearedLogoutConfirmationCookie,
  buildLogoutConfirmationCookie,
} from '../../../_oidc-provider/features/rp-initiated-logout/cookies';
import { stores } from '../../../_oidc-provider/provider';
import { POST } from './route';

// provider.ts keeps its stores in the key-value store of db/ (in memory for
// the tests, vitest.config.ts) for the whole file, so every test signs a
// browser in with a session of its own.

afterEach(() => vi.restoreAllMocks());

/** Make the signing key provider that provider.ts keeps on globalThis fail to load the keys. */
function failToLoadSigningKeys(): void {
  const registry = globalThis as typeof globalThis & { __oidcSigningKeyProvider: SigningKeyProvider };
  vi.spyOn(registry.__oidcSigningKeyProvider, 'getSigningKeys').mockRejectedValue(new Error('the key store is down'));
}

/**
 * Put an OP session for alice into the store, and return its id with the
 * Cookie header of the browser that holds it and the confirmation cookie of
 * secret-1 (redirecting to redirectTo after the approval).
 */
async function confirmingBrowser(redirectTo: string | null = null): Promise<{ sessionId: string; cookie: string }> {
  const sessionId = 'approve-session-' + crypto.randomUUID();
  await stores.browserSessionStore.set(sessionId, { subject: 'alice', authTime: Math.floor(Date.now() / 1000) - 30 });
  const cookies = [buildSessionCookie(sessionId), buildLogoutConfirmationCookie({ csrfSecret: 'secret-1', redirectTo })];
  return { sessionId, cookie: cookies.map((cookie) => cookie.split(';')[0]).join('; ') };
}

/** The approval of the confirmation form, posting csrfToken from the browser that sends cookie. */
function approval(cookie: string, csrfToken: string): Request {
  return requestTo('/logout/approve', {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ csrf_token: csrfToken }),
  });
}

describe('POST', () => {
  // RP-Initiated Logout 1.0 §2: the End-User approved on the screen this browser saw.
  it('should end the session and show the completed screen, clearing the session and confirmation cookies', async () => {
    const { sessionId, cookie } = await confirmingBrowser();

    const response = await POST(approval(cookie, 'secret-1'));

    expect({
      status: response.status,
      cacheControl: response.headers.get('Cache-Control'),
      setCookies: response.headers.getSetCookie(),
    }).toEqual({
      status: 200,
      cacheControl: 'no-store',
      setCookies: [buildClearedSessionCookie(), buildClearedLogoutConfirmationCookie()],
    });
    expect(await response.text()).toContain('<h1>Logged out</h1>');
    expect(await stores.browserSessionStore.get(sessionId)).toBeUndefined();
  });

  // RP-Initiated Logout 1.0 §3: the redirect decided when the screen was shown, carried in the cookie.
  it('should redirect 302 to the redirect of the confirmation cookie', async () => {
    const { sessionId, cookie } = await confirmingBrowser('https://rp.example.com/bye?state=xyz+1');

    const response = await POST(approval(cookie, 'secret-1'));

    expect({
      status: response.status,
      location: response.headers.get('Location'),
      setCookies: response.headers.getSetCookie(),
    }).toEqual({
      status: 302,
      location: 'https://rp.example.com/bye?state=xyz+1',
      setCookies: [buildClearedSessionCookie(), buildClearedLogoutConfirmationCookie()],
    });
    expect(await stores.browserSessionStore.get(sessionId)).toBeUndefined();
  });

  // A forged, replayed or expired confirmation deletes nothing.
  it('should answer the error page with 400 and keep the session for a csrf_token that does not match', async () => {
    const { sessionId, cookie } = await confirmingBrowser();

    const response = await POST(approval(cookie, 'secret-2'));

    expect({ status: response.status, setCookies: response.headers.getSetCookie() }).toEqual({ status: 400, setCookies: [] });
    expect(await response.text()).toContain('<p>Invalid logout confirmation</p>');
    expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: 'alice' });
  });

  // Like the other endpoints of every framework, the endpoint stops when the signing keys cannot be loaded.
  it('should answer 503 server_error without reading the form or ending the session when the signing keys cannot be loaded', async () => {
    const { sessionId, cookie } = await confirmingBrowser();
    const request = approval(cookie, 'secret-1');
    failToLoadSigningKeys();

    const response = await POST(request);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
    expect(request.bodyUsed).toBe(false);
    expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: 'alice' });
  });
});
