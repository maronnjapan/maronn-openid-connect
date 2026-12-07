import type { SigningKeyProvider } from '@maronn-openid-connect/core';
import { validateCibaLoginSubmission } from '@maronn-openid-connect/experimental/ciba';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestTo } from '../../../test-support/context';
import { pendingCibaRecord } from '../../../test-support/fixtures';
import { buildSessionCookie } from '../../_oidc-provider/cookies';
import { cibaAuthenticationRequestStore, cibaLoginTransactionStore } from '../../_oidc-provider/features/ciba/store';
import { stores } from '../../_oidc-provider/provider';
import { GET } from './route';

// The CIBA feature keeps its requests and login transactions in the stores of
// _oidc-provider/features/ciba/store.ts, and provider.ts its sessions in the
// key-value store of db/ (in memory for the tests, vitest.config.ts), all for
// the whole file: every test signs in a user of its own.

afterEach(() => vi.restoreAllMocks());

/** Make the signing key provider that provider.ts keeps on globalThis fail to load the keys. */
function failToLoadSigningKeys(): void {
  const registry = globalThis as typeof globalThis & { __oidcSigningKeyProvider: SigningKeyProvider };
  vi.spyOn(registry.__oidcSigningKeyProvider, 'getSigningKeys').mockRejectedValue(new Error('the key store is down'));
}

/** A user no other test uses, and the Cookie header of a browser with an OP session for that user. */
async function signedInBrowser(): Promise<{ subject: string; cookie: string }> {
  const subject = 'ciba-user-' + crypto.randomUUID();
  const sessionId = 'ciba-session-' + crypto.randomUUID();
  await stores.browserSessionStore.set(sessionId, { subject, authTime: Math.floor(Date.now() / 1000) - 30 });
  return { subject, cookie: buildSessionCookie(sessionId).split(';')[0] ?? '' };
}

describe('GET', () => {
  // The binding cookie is what stops a forged sign-in (login CSRF).
  it('should render the sign-in form with a binding cookie that validates against a new login transaction, never cached', async () => {
    const response = await GET(requestTo('/ciba'));
    const html = await response.text();
    const [, transactionId = '', csrfToken = ''] =
      /name="login_transaction_id" value="([^"]*)" \/>\s*<input type="hidden" name="csrf_token" value="([^"]*)" \/>/.exec(html) ?? [];
    const [bindingCookie = ''] = response.headers.getSetCookie();
    const [, bindingSecret = '', maxAge = '0'] =
      new RegExp(`^oidc_ciba_login_${transactionId}=([A-Za-z0-9_-]{43}); HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=(\\d+)$`).exec(bindingCookie) ?? [];

    expect({
      status: response.status,
      contentType: response.headers.get('Content-Type'),
      cacheControl: response.headers.get('Cache-Control'),
      setCookies: response.headers.getSetCookie().length,
    }).toEqual({ status: 200, contentType: 'text/html; charset=UTF-8', cacheControl: 'no-store', setCookies: 1 });
    expect(html).toContain('<form method="POST" action="/ciba/login">');
    expect(Number(maxAge)).toBeGreaterThan(590);
    await expect(
      validateCibaLoginSubmission({ transactionId, csrfToken, bindingSecret, store: cibaLoginTransactionStore }),
    ).resolves.toMatchObject({ id: transactionId, loginAttempts: 0 });
  });

  // CIBA Core 1.0 §7.1: the screen shows the client, the scopes and the binding_message.
  it("should list the signed-in user's pending requests with their binding_message and a fresh csrf_token, without a cookie", async () => {
    const { subject, cookie } = await signedInBrowser();
    const record = pendingCibaRecord({ subject, bindingMessage: 'W4SCT', csrfToken: 'old-token' });
    await cibaAuthenticationRequestStore.save(record);

    const response = await GET(requestTo('/ciba', { headers: { Cookie: cookie } }));
    const html = await response.text();

    expect({ status: response.status, setCookies: response.headers.getSetCookie() }).toEqual({ status: 200, setCookies: [] });
    expect(html).toContain('<p>Client <strong>ciba-client</strong> is requesting access to the following scopes:</p>');
    expect(html).toContain('<li>openid</li>\n      <li>profile</li>');
    expect(html).toContain('<p>Confirm that your device is showing this message: <strong>W4SCT</strong></p>');
    expect(html).toMatch(/<p>This request expires in 1(19|20) seconds\.<\/p>/);
    expect(html).toContain(`<input type="hidden" name="auth_req_id" value="${record.authReqId}" />`);
    expect(record.csrfToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(html).toContain(`<input type="hidden" name="csrf_token" value="${record.csrfToken}" />`);
  });

  it('should say there is no pending request when the signed-in user has none', async () => {
    const { cookie } = await signedInBrowser();

    const response = await GET(requestTo('/ciba', { headers: { Cookie: cookie } }));

    expect(response.status).toBe(200);
    expect(await response.text()).toContain('<p>No pending sign-in requests.</p>');
  });

  // Like the other endpoints of every framework, the endpoint stops when the signing keys cannot be loaded.
  it('should answer 503 server_error without starting a login transaction when the signing keys cannot be loaded', async () => {
    const save = vi.spyOn(cibaLoginTransactionStore, 'save');
    failToLoadSigningKeys();

    const response = await GET(requestTo('/ciba'));

    expect({ status: response.status, setCookies: response.headers.getSetCookie() }).toEqual({ status: 503, setCookies: [] });
    expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
    expect(save).not.toHaveBeenCalled();
  });
});
