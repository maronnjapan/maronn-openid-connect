import type { SigningKeyProvider } from '@maronn-openid-connect/core';
import {
  generateUniqueUserCode,
  INVALID_USER_CODE_MESSAGE,
  validateVerificationBinding,
} from '@maronn-openid-connect/experimental/device-authorization-grant';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestTo } from '../../../test-support/context';
import { pendingDeviceRecord } from '../../../test-support/fixtures';
import { buildSessionCookie } from '../../_oidc-provider/cookies';
import { deviceAuthorizationStore } from '../../_oidc-provider/features/device-authorization-grant/store';
import { stores } from '../../_oidc-provider/provider';
import { GET, POST } from './route';

// The device-authorization-grant feature keeps its records in one
// deviceAuthorizationStore, and provider.ts its sessions in the key-value
// store of db/ (in memory for the tests, vitest.config.ts), both for the
// whole file: every test saves a record with a user_code of its own and signs
// a browser in with a session of its own.

afterEach(() => vi.restoreAllMocks());

/** Make the signing key provider that provider.ts keeps on globalThis fail to load the keys. */
function failToLoadSigningKeys(): void {
  const registry = globalThis as typeof globalThis & { __oidcSigningKeyProvider: SigningKeyProvider };
  vi.spyOn(registry.__oidcSigningKeyProvider, 'getSigningKeys').mockRejectedValue(new Error('the key store is down'));
}

/** Save a pending record with a user_code no other test uses, asking for openid and email. */
async function savedRecord() {
  const record = pendingDeviceRecord({ ...(await generateUniqueUserCode(deviceAuthorizationStore)), scope: ['openid', 'email'] });
  await deviceAuthorizationStore.save(record);
  return record;
}

/** The Cookie header of a browser with an OP session of its own. */
async function signedInBrowser(): Promise<string> {
  const sessionId = 'device-session-' + crypto.randomUUID();
  await stores.browserSessionStore.set(sessionId, { subject: 'alice', authTime: Math.floor(Date.now() / 1000) - 30 });
  return buildSessionCookie(sessionId).split(';')[0] ?? '';
}

/** The submission of the code entry form with userCode, from a browser that sends cookie (none by default). */
function codeSubmission(userCode: string, cookie?: string): Request {
  return requestTo('/device', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      ...(cookie === undefined ? {} : { Cookie: cookie }),
    },
    body: new URLSearchParams({ user_code: userCode }),
  });
}

describe('GET', () => {
  // RFC 8628 §3.3.1: verification_uri_complete only pre-fills the field.
  it('should render the code entry form pre-filled with the user_code of the query, never cached', async () => {
    const response = await GET(new NextRequest(requestTo('/device?user_code=BCDF-GHJK')));

    expect({
      status: response.status,
      contentType: response.headers.get('Content-Type'),
      cacheControl: response.headers.get('Cache-Control'),
    }).toEqual({ status: 200, contentType: 'text/html; charset=UTF-8', cacheControl: 'no-store' });
    expect(await response.text()).toContain('<input type="text" id="user_code" name="user_code" value="BCDF-GHJK" required />');
  });

  // Like the other endpoints of every framework, the endpoint stops when the signing keys cannot be loaded.
  it('should answer 503 server_error instead of the form when the signing keys cannot be loaded', async () => {
    failToLoadSigningKeys();

    const response = await GET(new NextRequest(requestTo('/device?user_code=BCDF-GHJK')));

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
  });
});

describe('POST', () => {
  // RFC 8628 §5.1: unknown, used and expired codes share one reason-free answer.
  it('should answer an unknown code with the code entry form and the reason-free message with 400', async () => {
    const response = await POST(codeSubmission('ZZZZ-ZZZZ'));

    expect({ status: response.status, setCookies: response.headers.getSetCookie() }).toEqual({ status: 400, setCookies: [] });
    expect(await response.text()).toContain(INVALID_USER_CODE_MESSAGE);
  });

  // RFC 8628 §3.3: without an OP session the End-User signs in next, from the browser the binding cookie names.
  it('should answer a matching code with the sign-in form and a binding cookie that validates against the record', async () => {
    const record = await savedRecord();

    const response = await POST(codeSubmission(record.userCodeDisplay));
    const [bindingCookie = ''] = response.headers.getSetCookie();
    const [, bindingSecret = '', maxAge = '0'] =
      new RegExp(`^oidc_device_${record.userCode}=([A-Za-z0-9_-]{43}); HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=(\\d+)$`).exec(bindingCookie) ?? [];
    const html = await response.text();

    expect({ status: response.status, setCookies: response.headers.getSetCookie().length }).toEqual({ status: 200, setCookies: 1 });
    expect(Number(maxAge)).toBeGreaterThan(590);
    expect(html).toContain('<form method="POST" action="/device/login">');
    expect(html).toContain(`<input type="hidden" name="csrf_token" value="${record.csrfToken}" />`);
    await expect(validateVerificationBinding(record, bindingSecret)).resolves.toBeUndefined();
  });

  it('should answer a matching code with the approval screen and the binding cookie when the browser has an OP session', async () => {
    const record = await savedRecord();

    const response = await POST(codeSubmission(record.userCodeDisplay.toLowerCase(), await signedInBrowser()));
    const html = await response.text();

    expect({ status: response.status, setCookies: response.headers.getSetCookie().length }).toEqual({ status: 200, setCookies: 1 });
    expect(response.headers.getSetCookie()[0]).toMatch(new RegExp(`^oidc_device_${record.userCode}=`));
    expect(html).toContain('<form method="POST" action="/device/approve">');
    expect(html).toContain('Client <strong>device-client</strong> is requesting access to the following scopes:');
    expect(html).toContain('<li>openid</li>\n    <li>email</li>');
  });

  // Like the other endpoints of every framework, the endpoint stops when the signing keys cannot be loaded.
  it('should answer 503 server_error without reading the form or binding the record when the signing keys cannot be loaded', async () => {
    const record = await savedRecord();
    const request = codeSubmission(record.userCodeDisplay);
    failToLoadSigningKeys();

    const response = await POST(request);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
    expect(request.bodyUsed).toBe(false);
    expect(record).toMatchObject({ bindingHash: null, csrfToken: null });
  });
});
