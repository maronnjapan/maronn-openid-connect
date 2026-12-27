import { describe, expect, it } from 'vitest';
import { formsOn, openBrowser } from '../../../../../../test-support/browser';
import { providerDependencies, providerRequestTo } from '../../../../../../test-support/context';
import { pendingDeviceRecord } from '../../../../../../test-support/fixtures';
import { codeLogin, codeLoginView } from '../../../../../../test-support/login-methods';
import { registerUser } from '../../../../db/memory/users';
import { passwordLogin } from '../../../../endpoints/login/password-login';
import type { LoginPolicy } from '../../../../login-policy';
import { edge } from '../../../../provider';
import { InMemoryDeviceAuthorizationStore } from '../../store';
import { deviceApproveRoute, deviceRoute } from './pages';

const PASSWORD = { username: 'alice', password: 'correct-password' };

/** The provider with alice and a device waiting for approval, and a browser on it. */
async function setUp(loginPolicy?: LoginPolicy) {
  const { deps, db } = await providerDependencies({
    options: { loginMethods: [passwordLogin, codeLogin], loginPolicy },
  });
  await registerUser(db, { sub: PASSWORD.username, password: PASSWORD.password });
  const deviceAuthorizationStore = new InMemoryDeviceAuthorizationStore();
  const record = pendingDeviceRecord();
  await deviceAuthorizationStore.save(record);
  const browser = openBrowser({ ...deps, deviceAuthorizationStore }, [codeLoginView]);
  return {
    deps: { ...deps, deviceAuthorizationStore },
    browser,
    enterUserCode: async () =>
      browser.submit(await browser.open('/device'), 'name="user_code"', { user_code: record.userCodeDisplay }),
    approved: () => deviceAuthorizationStore.findByDeviceCode(record.deviceCode),
  };
}

describe('deviceRoute', () => {
  // RFC 8628 §3.3.1: verification_uri_complete only pre-fills the field.
  it('should show the code entry form with the code of the query', async () => {
    const { deps } = await providerDependencies();
    const response = await deviceRoute.handlers.GET({ request: providerRequestTo('/device?user_code=BCDF-GHJK'), deps, edge });

    expect([response.status, response.cookies]).toEqual([200, []]);
    expect(response.body).toContain('value="BCDF-GHJK"');
  });
});

describe('deviceApproveRoute', () => {
  // RFC 8628 §5.4: the approval screen opens only in the browser the code was entered in.
  it('should answer 403 with the error page to a browser that did not enter the code', async () => {
    const { deps } = await setUp();
    const response = await deviceApproveRoute.handlers.GET({ request: providerRequestTo('/device/approve?user_code=BCDF-GHJK'), deps, edge });

    expect(response.status).toBe(403);
    expect(response.body).toContain('Device verification binding is missing');
  });
});

describe('The device screens', () => {
  // RFC 8628 §3.3: code entry, login and approval in one browser.
  it('should ask for the login on the login page between the code and the approval', async () => {
    const { browser, enterUserCode, approved } = await setUp(() => ({ complete: true }));

    const login = await enterUserCode();
    const approval = await browser.submit(login, 'name="password"', PASSWORD);
    const completed = await browser.submit(approval, 'value="approve"', { decision: 'approve' });

    expect([login, approval, completed].map(({ path }) => path)).toEqual(['/login', '/device/approve', '/device/approve']);
    expect(completed.html).toContain('You approved <strong>device-client</strong>.');
    expect(await approved()).toMatchObject({ status: 'approved', amr: ['pwd'] });
  });

  it('should ask for the other method the policy asks for before it shows the approval screen', async () => {
    const { browser, enterUserCode, approved } = await setUp(({ completed }) =>
      completed.some(({ method }) => method === 'code') ? { complete: true } : { next: ['code'] },
    );

    const second = await browser.submit(await enterUserCode(), 'name="password"', PASSWORD);
    const approval = await browser.submit(second, 'name="code"', { code: '123456' });
    await browser.submit(approval, 'value="approve"', { decision: 'approve' });

    expect([second.path, formsOn(second), approval.path]).toEqual(['/login', ['code'], '/device/approve']);
    expect(await approved()).toMatchObject({ status: 'approved', amr: ['pwd', 'otp'] });
  });
});
