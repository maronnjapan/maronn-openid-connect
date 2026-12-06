import type { SigningKeyProvider } from '@maronn-openid-connect/core';
import {
  generateUniqueUserCode,
  INVALID_USER_CODE_MESSAGE,
  issueVerificationBinding,
} from '@maronn-openid-connect/experimental/device-authorization-grant';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestTo } from '../../../../test-support/context';
import { pendingDeviceRecord } from '../../../../test-support/fixtures';
import { buildSessionCookie } from '../../../_oidc-provider/cookies';
import { buildClearedDeviceBindingCookie } from '../../../_oidc-provider/features/device-authorization-grant/cookies';
import { deviceAuthorizationStore } from '../../../_oidc-provider/features/device-authorization-grant/store';
import { stores } from '../../../_oidc-provider/provider';
import { POST } from './route';

// The device-authorization-grant feature keeps its records in one
// deviceAuthorizationStore, and provider.ts its sessions and consents in the
// key-value store of db/ (in memory for the tests, vitest.config.ts), both for
// the whole file: every test saves a record with a user_code of its own, for
// a user of its own.

const AUTH_TIME = Math.floor(Date.now() / 1000) - 30;

afterEach(() => vi.restoreAllMocks());

/** Make the signing key provider that provider.ts keeps on globalThis fail to load the keys. */
function failToLoadSigningKeys(): void {
  const registry = globalThis as typeof globalThis & { __oidcSigningKeyProvider: SigningKeyProvider };
  vi.spyOn(registry.__oidcSigningKeyProvider, 'getSigningKeys').mockRejectedValue(new Error('the key store is down'));
}

/**
 * Save a pending record with a user_code no other test uses, asking for openid
 * and email, and bind it to a browser, as POST /device does. Return the
 * record, its csrf_token, the user, and the Cookie header of that browser:
 * with the OP session of the user (unless signedIn is false) and the binding
 * cookie (unless binding is false).
 */
async function approvingBrowser(input: { signedIn?: boolean; binding?: boolean } = {}) {
  const record = pendingDeviceRecord({ ...(await generateUniqueUserCode(deviceAuthorizationStore)), scope: ['openid', 'email'] });
  await deviceAuthorizationStore.save(record);
  const { bindingSecret, csrfToken } = await issueVerificationBinding(record, deviceAuthorizationStore);
  const subject = 'device-approver-' + crypto.randomUUID();
  const sessionId = 'device-session-' + crypto.randomUUID();
  await stores.browserSessionStore.set(sessionId, { subject, authTime: AUTH_TIME });
  const cookies = [
    ...(input.signedIn === false ? [] : [buildSessionCookie(sessionId).split(';')[0]]),
    ...(input.binding === false ? [] : [`oidc_device_${record.userCode}=${bindingSecret}`]),
  ];
  return { record, csrfToken, subject, cookie: cookies.join('; ') };
}

/** The submission of the approve / deny form with decision, from the browser that sends cookie. */
function decide(cookie: string, fields: { userCode: string; csrfToken: string; decision: string }): Request {
  return requestTo('/device/approve', {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ user_code: fields.userCode, csrf_token: fields.csrfToken, decision: fields.decision }),
  });
}

describe('POST', () => {
  it('should answer the code entry form with 400 when the code matches no pending record', async () => {
    const { csrfToken, cookie } = await approvingBrowser();

    const response = await POST(decide(cookie, { userCode: 'ZZZZ-ZZZZ', csrfToken, decision: 'approve' }));

    expect(response.status).toBe(400);
    expect(await response.text()).toContain(INVALID_USER_CODE_MESSAGE);
  });

  it('should answer the error page with 401 and leave the record pending without an OP session', async () => {
    const { record, csrfToken, cookie } = await approvingBrowser({ signedIn: false });

    const response = await POST(decide(cookie, { userCode: record.userCodeDisplay, csrfToken, decision: 'approve' }));

    expect(response.status).toBe(401);
    expect(await response.text()).toContain('<p>Sign in again to approve this device</p>');
    expect(record.status).toBe('pending');
  });

  // RFC 8628 §5.4: without the binding cookie a forged approval (consent coercion) is refused.
  it('should answer the error page with 403 and leave the record pending without the binding cookie', async () => {
    const { record, csrfToken, cookie } = await approvingBrowser({ binding: false });

    const response = await POST(decide(cookie, { userCode: record.userCodeDisplay, csrfToken, decision: 'approve' }));

    expect(response.status).toBe(403);
    expect(await response.text()).toContain('<p>Device verification binding is missing</p>');
    expect(record.status).toBe('pending');
  });

  // RFC 8628 §3.3 / §3.5: the device receives tokens for the approved record on its next poll.
  it('should approve the record for the session user, record the consent and the grant, and clear the binding cookie', async () => {
    const { record, csrfToken, subject, cookie } = await approvingBrowser();

    const response = await POST(decide(cookie, { userCode: record.userCodeDisplay, csrfToken, decision: 'approve' }));

    expect({ status: response.status, setCookies: response.headers.getSetCookie() }).toEqual({
      status: 200,
      setCookies: [buildClearedDeviceBindingCookie(record.userCode)],
    });
    expect(await response.text()).toContain('<p>You approved <strong>device-client</strong>.</p>');
    expect(record).toMatchObject({
      status: 'approved',
      subject,
      authTime: AUTH_TIME,
      approvedScope: ['openid', 'email'],
      bindingHash: null,
      csrfToken: null,
    });
    expect(record.grantId).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // OIDC Core 1.0 §3.1.2.4: a later authorization code flow skips the consent screen.
    expect(await stores.consentStore.hasConsent(subject, 'device-client', ['openid', 'email'])).toBe(true);
    expect(await stores.consentStore.revoke(subject, 'device-client')).toEqual([record.grantId]);
  });

  it('should deny the record for any decision other than approve and record no consent', async () => {
    const { record, csrfToken, subject, cookie } = await approvingBrowser();

    const response = await POST(decide(cookie, { userCode: record.userCodeDisplay, csrfToken, decision: 'deny' }));

    expect({ status: response.status, setCookies: response.headers.getSetCookie() }).toEqual({
      status: 200,
      setCookies: [buildClearedDeviceBindingCookie(record.userCode)],
    });
    expect(await response.text()).toContain('<p>You denied <strong>device-client</strong>.</p>');
    expect(record).toMatchObject({ status: 'denied', bindingHash: null, csrfToken: null });
    expect(await stores.consentStore.hasConsent(subject, 'device-client', ['openid'])).toBe(false);
  });

  // Like the other endpoints of every framework, the endpoint stops when the signing keys cannot be loaded.
  it('should answer 503 server_error without reading the form or deciding the record when the signing keys cannot be loaded', async () => {
    const { record, csrfToken, cookie } = await approvingBrowser();
    const request = decide(cookie, { userCode: record.userCodeDisplay, csrfToken, decision: 'approve' });
    failToLoadSigningKeys();

    const response = await POST(request);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
    expect(request.bodyUsed).toBe(false);
    expect(record.status).toBe('pending');
  });
});
