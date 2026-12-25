import { describe, expect, it } from 'vitest';
import { openBrowser } from '../../../../../../test-support/browser';
import { providerDependencies } from '../../../../../../test-support/context';
import { pendingCibaRecord } from '../../../../../../test-support/fixtures';
import { codeLogin } from '../../../../../../test-support/login-methods';
import { registerUser } from '../../../../db/memory/users';
import { passwordLogin } from '../../../../endpoints/login/password-login';
import type { LoginPolicy } from '../../../../login-policy';
import { createInMemoryCibaAuthenticationRequestStore } from '../../request-store';

describe('The CIBA screens with a loginPolicy', () => {
  /** The provider with alice and a request waiting for her approval, and a browser on it. */
  async function setUp(loginPolicy: LoginPolicy) {
    const { deps, db } = await providerDependencies({
      options: { loginMethods: [passwordLogin, codeLogin], loginPolicy },
    });
    await registerUser(db, { sub: 'alice', password: 'correct-password' });
    const cibaAuthenticationRequestStore = createInMemoryCibaAuthenticationRequestStore();
    const record = pendingCibaRecord();
    await cibaAuthenticationRequestStore.save(record);
    return {
      browser: openBrowser({ ...deps, cibaAuthenticationRequestStore }),
      status: async () => (await cibaAuthenticationRequestStore.findByAuthReqId(record.authReqId))?.status,
    };
  }

  const PASSWORD = { username: 'alice', password: 'correct-password' };
  const MISSING_METHODS = 'Sign in from an application with every login method this provider requires, then try again.';

  it('should approve the request when the password is enough', async () => {
    const { browser, status } = await setUp(() => ({ complete: true }));

    const requests = await browser.submit(await browser.open('/ciba'), 'name="password"', PASSWORD);
    const completed = await browser.submit(requests, 'value="approve"', { decision: 'approve' });

    expect(completed.html).toContain('You approved <strong>ciba-client</strong>.');
    expect(await status()).toBe('approved');
  });

  // The CIBA screens have a password form only, so what the policy asks for besides cannot be done there.
  it('should answer 403 at the login when the policy asks for another method', async () => {
    const { browser, status } = await setUp(() => ({ next: ['code'] }));

    const refused = await browser.submit(await browser.open('/ciba'), 'name="password"', PASSWORD);

    expect(refused).toMatchObject({ path: '/ciba/login', status: 403, html: expect.stringContaining(MISSING_METHODS) });
    expect(await status()).toBe('pending');
  });

  it('should answer 403 to a browser signed in before, when the policy asks for another method since then', async () => {
    let next: string[] = [];
    const { browser, status } = await setUp(() => (next.length === 0 ? { complete: true } : { next }));
    const requests = await browser.submit(await browser.open('/ciba'), 'name="password"', PASSWORD);

    next = ['code'];
    const refused = [await browser.submit(requests, 'value="approve"', { decision: 'approve' }), await browser.open('/ciba')];

    expect(refused).toMatchObject([
      { path: '/ciba/approve', status: 403, html: expect.stringContaining(MISSING_METHODS) },
      { path: '/ciba', status: 403, html: expect.stringContaining(MISSING_METHODS) },
    ]);
    expect(await status()).toBe('pending');
  });
});
