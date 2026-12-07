import type { SigningKeyProvider } from '@maronn-openid-connect/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestTo } from '../../../../test-support/context';
import { pendingCibaRecord } from '../../../../test-support/fixtures';
import { buildSessionCookie } from '../../../_oidc-provider/cookies';
import { cibaAuthenticationRequestStore } from '../../../_oidc-provider/features/ciba/store';
import { stores } from '../../../_oidc-provider/provider';
import { POST } from './route';

// The CIBA feature keeps its requests in the cibaAuthenticationRequestStore of
// _oidc-provider/features/ciba/store.ts, and provider.ts its sessions and
// consents in the key-value store of db/ (in memory for the tests,
// vitest.config.ts), all for the whole file: every test saves a request for a
// user of its own.

const AUTH_TIME = Math.floor(Date.now() / 1000) - 30;

afterEach(() => vi.restoreAllMocks());

/** Make the signing key provider that provider.ts keeps on globalThis fail to load the keys. */
function failToLoadSigningKeys(): void {
  const registry = globalThis as typeof globalThis & { __oidcSigningKeyProvider: SigningKeyProvider };
  vi.spyOn(registry.__oidcSigningKeyProvider, 'getSigningKeys').mockRejectedValue(new Error('the key store is down'));
}

/**
 * Save a pending request whose csrf_token the listing issued, for a user no
 * other test uses (or for another user when addressedElsewhere is true), and
 * return it with that user and the Cookie header of a browser with the user's
 * OP session (none when signedIn is false).
 */
async function reviewingBrowser(input: { signedIn?: boolean; addressedElsewhere?: boolean } = {}) {
  const subject = 'ciba-reviewer-' + crypto.randomUUID();
  const record = pendingCibaRecord({
    subject: input.addressedElsewhere ? 'someone-else-' + crypto.randomUUID() : subject,
    csrfToken: 'csrf-1',
  });
  await cibaAuthenticationRequestStore.save(record);
  const sessionId = 'ciba-session-' + crypto.randomUUID();
  await stores.browserSessionStore.set(sessionId, { subject, authTime: AUTH_TIME });
  const cookie = input.signedIn === false ? 'unrelated=1' : (buildSessionCookie(sessionId).split(';')[0] ?? '');
  return { record, subject, cookie };
}

/** The submission of the approve / deny form with decision, from the browser that sends cookie. */
function decide(cookie: string, fields: { authReqId: string; csrfToken: string; decision: string }): Request {
  return requestTo('/ciba/approve', {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ auth_req_id: fields.authReqId, csrf_token: fields.csrfToken, decision: fields.decision }),
  });
}

describe('POST', () => {
  it('should answer the error page with 401 and leave the request pending without an OP session', async () => {
    const { record, cookie } = await reviewingBrowser({ signedIn: false });

    const response = await POST(decide(cookie, { authReqId: record.authReqId, csrfToken: 'csrf-1', decision: 'approve' }));

    expect(response.status).toBe(401);
    expect(await response.text()).toContain('<p>Sign in again to review this request</p>');
    expect(record.status).toBe('pending');
  });

  it('should answer the error page with 400 and leave the request pending for a decision other than approve or deny', async () => {
    const { record, cookie } = await reviewingBrowser();

    const response = await POST(decide(cookie, { authReqId: record.authReqId, csrfToken: 'csrf-1', decision: 'maybe' }));
    const html = await response.text();

    expect(response.status).toBe(400);
    expect(html).toContain('<p>invalid_request</p>');
    expect(html).toContain('<p>decision must be approve or deny</p>');
    expect(record.status).toBe('pending');
  });

  // CIBA Core 1.0 §11: the client receives tokens for the approved request on its next poll.
  it('should approve the request with the session auth_time, record the consent and the grant, and set no cookie', async () => {
    const { record, subject, cookie } = await reviewingBrowser();

    const response = await POST(decide(cookie, { authReqId: record.authReqId, csrfToken: 'csrf-1', decision: 'approve' }));

    expect({ status: response.status, setCookies: response.headers.getSetCookie() }).toEqual({ status: 200, setCookies: [] });
    expect(await response.text()).toContain('<p>You approved <strong>ciba-client</strong>.</p>');
    expect(record).toMatchObject({
      status: 'approved',
      authTime: AUTH_TIME,
      approvedScope: ['openid', 'profile'],
      csrfToken: null,
    });
    expect(record.grantId).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // OIDC Core 1.0 §3.1.2.4: a later authorization code flow skips the consent screen.
    expect(await stores.consentStore.hasConsent(subject, 'ciba-client', ['openid', 'profile'])).toBe(true);
    expect(await stores.consentStore.revoke(subject, 'ciba-client')).toEqual([record.grantId]);
  });

  it('should deny the request and record no consent', async () => {
    const { record, subject, cookie } = await reviewingBrowser();

    const response = await POST(decide(cookie, { authReqId: record.authReqId, csrfToken: 'csrf-1', decision: 'deny' }));

    expect(response.status).toBe(200);
    expect(await response.text()).toContain('<p>You denied <strong>ciba-client</strong>.</p>');
    expect(record).toMatchObject({ status: 'denied', csrfToken: null });
    expect(await stores.consentStore.hasConsent(subject, 'ciba-client', ['openid'])).toBe(false);
  });

  // The approval is bound to the OP session: another user's request cannot be decided.
  it("should answer the error page with 403 and leave another user's request pending", async () => {
    const { record, cookie } = await reviewingBrowser({ addressedElsewhere: true });

    const response = await POST(decide(cookie, { authReqId: record.authReqId, csrfToken: 'csrf-1', decision: 'approve' }));

    expect(response.status).toBe(403);
    expect(await response.text()).toContain('<p>The authentication request could not be verified</p>');
    expect(record.status).toBe('pending');
  });

  it('should answer the error page with 403 and leave the request pending when the csrf_token does not match', async () => {
    const { record, cookie } = await reviewingBrowser();

    const response = await POST(decide(cookie, { authReqId: record.authReqId, csrfToken: 'forged', decision: 'deny' }));

    expect(response.status).toBe(403);
    expect(await response.text()).toContain('<p>The authentication request could not be verified</p>');
    expect(record.status).toBe('pending');
  });

  // Like the other endpoints of every framework, the endpoint stops when the signing keys cannot be loaded.
  it('should answer 503 server_error without reading the form or deciding the request when the signing keys cannot be loaded', async () => {
    const { record, cookie } = await reviewingBrowser();
    const request = decide(cookie, { authReqId: record.authReqId, csrfToken: 'csrf-1', decision: 'approve' });
    failToLoadSigningKeys();

    const response = await POST(request);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
    expect(request.bodyUsed).toBe(false);
    expect(record.status).toBe('pending');
  });
});
