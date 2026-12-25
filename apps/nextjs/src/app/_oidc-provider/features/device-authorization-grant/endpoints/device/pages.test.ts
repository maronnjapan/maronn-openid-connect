import { describe, expect, it } from 'vitest';
import { openBrowser } from '../../../../../../test-support/browser';
import { providerDependencies, providerRequestTo } from '../../../../../../test-support/context';
import { pendingDeviceRecord } from '../../../../../../test-support/fixtures';
import { codeLogin } from '../../../../../../test-support/login-methods';
import { registerUser } from '../../../../db/memory/users';
import { passwordLogin } from '../../../../endpoints/login/password-login';
import type { LoginPolicy } from '../../../../login-policy';
import { edge } from '../../../../provider';
import { InMemoryDeviceAuthorizationStore } from '../../store';
import { deviceRoute } from './pages';

describe('deviceRoute', () => {
  // RFC 8628 §3.3.1: verification_uri_complete only pre-fills the field.
  it('should show the code entry form with the code of the query', async () => {
    const { deps } = await providerDependencies();
    const response = await deviceRoute.handlers.GET({ request: providerRequestTo('/device?user_code=BCDF-GHJK'), deps, edge });

    expect([response.status, response.cookies]).toEqual([200, []]);
    expect(response.body).toContain('value="BCDF-GHJK"');
  });
});

describe('The device screens with a loginPolicy', () => {
  /** The provider with alice and a device waiting for approval, and a browser on it. */
  async function setUp(loginPolicy: LoginPolicy) {
    const { deps, db } = await providerDependencies({
      options: { loginMethods: [passwordLogin, codeLogin], loginPolicy },
    });
    await registerUser(db, { sub: 'alice', password: 'correct-password' });
    const deviceAuthorizationStore = new InMemoryDeviceAuthorizationStore();
    const record = pendingDeviceRecord();
    await deviceAuthorizationStore.save(record);
    const browser = openBrowser({ ...deps, deviceAuthorizationStore });
    return {
      browser,
      enterUserCode: async () =>
        browser.submit(await browser.open('/device'), 'name="user_code"', { user_code: record.userCodeDisplay }),
      status: async () => (await deviceAuthorizationStore.findByDeviceCode(record.deviceCode))?.status,
    };
  }

  const PASSWORD = { username: 'alice', password: 'correct-password' };
  const MISSING_METHODS = 'Sign in from an application with every login method this provider requires, then try again.';

  it('should approve the device when the password is enough', async () => {
    const { browser, enterUserCode, status } = await setUp(() => ({ complete: true }));

    const approval = await browser.submit(await enterUserCode(), 'name="password"', PASSWORD);
    const completed = await browser.submit(approval, 'value="approve"', { decision: 'approve' });

    expect(completed.html).toContain('You approved <strong>device-client</strong>.');
    expect(await status()).toBe('approved');
  });

  // The device screens have a password form only, so what the policy asks for besides cannot be done there.
  it('should answer 403 at the login when the policy asks for another method', async () => {
    const { browser, enterUserCode, status } = await setUp(() => ({ next: ['code'] }));

    const refused = await browser.submit(await enterUserCode(), 'name="password"', PASSWORD);

    expect(refused).toMatchObject({ path: '/device/login', status: 403, html: expect.stringContaining(MISSING_METHODS) });
    expect(await status()).toBe('pending');
  });

  it('should answer 403 to a browser signed in before, when the policy asks for another method since then', async () => {
    let next: string[] = [];
    const { browser, enterUserCode, status } = await setUp(() => (next.length === 0 ? { complete: true } : { next }));
    const approval = await browser.submit(await enterUserCode(), 'name="password"', PASSWORD);

    next = ['code'];
    const refused = [await browser.submit(approval, 'value="approve"', { decision: 'approve' }), await enterUserCode()];

    expect(refused).toMatchObject([
      { path: '/device/approve', status: 403, html: expect.stringContaining(MISSING_METHODS) },
      { path: '/device', status: 403, html: expect.stringContaining(MISSING_METHODS) },
    ]);
    expect(await status()).toBe('pending');
  });
});
