import { describe, expect, it } from 'vitest';
import { formsOn, openBrowser } from '../../../../../../test-support/browser';
import { formPost, providerDependencies, providerRequestOf } from '../../../../../../test-support/context';
import { pendingCibaRecord } from '../../../../../../test-support/fixtures';
import { codeLogin, codeLoginView } from '../../../../../../test-support/login-methods';
import { registerUser } from '../../../../db/memory/users';
import { passwordLogin } from '../../../../endpoints/login/password-login';
import type { LoginPolicy } from '../../../../login-policy';
import { edge } from '../../../../provider';
import { createInMemoryCibaAuthenticationRequestStore } from '../../request-store';
import { cibaApproveRoute } from './pages';

const PASSWORD = { username: 'alice', password: 'correct-password' };

/** The provider with alice and a request waiting for her approval, and a browser on it. */
async function setUp(loginPolicy?: LoginPolicy) {
  const { deps, db } = await providerDependencies({
    options: { loginMethods: [passwordLogin, codeLogin], loginPolicy },
  });
  await registerUser(db, { sub: PASSWORD.username, password: PASSWORD.password });
  const cibaAuthenticationRequestStore = createInMemoryCibaAuthenticationRequestStore();
  const record = pendingCibaRecord();
  await cibaAuthenticationRequestStore.save(record);
  return {
    deps,
    browser: openBrowser({ ...deps, cibaAuthenticationRequestStore }, [codeLoginView]),
    approved: () => cibaAuthenticationRequestStore.findByAuthReqId(record.authReqId),
  };
}

describe('The CIBA screens', () => {
  it('should ask for the login on the login page, then list the requests and approve one', async () => {
    const { browser, approved } = await setUp(() => ({ complete: true }));

    const login = await browser.open('/ciba');
    const requests = await browser.submit(login, 'name="password"', PASSWORD);
    const completed = await browser.submit(requests, 'value="approve"', { decision: 'approve' });

    expect([login, requests, completed].map(({ path }) => path)).toEqual(['/login', '/ciba', '/ciba/approve']);
    expect(completed.html).toContain('You approved <strong>ciba-client</strong>.');
    expect(await approved()).toMatchObject({ status: 'approved', amr: ['pwd'] });
  });

  // The policy asks for the code for the client of the request, which is known once alice has signed in.
  it('should ask for the other method the policy asks for before it lists the requests', async () => {
    const { browser, approved } = await setUp(({ clientId, completed }) =>
      clientId !== 'ciba-client' || completed.some(({ method }) => method === 'code') ? { complete: true } : { next: ['code'] },
    );

    const first = await browser.open('/ciba');
    const second = await browser.submit(first, 'name="password"', PASSWORD);
    const requests = await browser.submit(second, 'name="code"', { code: '123456' });
    await browser.submit(requests, 'value="approve"', { decision: 'approve' });

    expect([first, second, requests].map(({ path }) => path)).toEqual(['/login', '/login', '/ciba']);
    expect(formsOn(second)).toEqual(['code']);
    expect(await approved()).toMatchObject({ status: 'approved', amr: ['pwd', 'otp'] });
  });

  it('should answer 400 with the error page for a decision other than approve or deny', async () => {
    const { deps } = await setUp();
    const request = providerRequestOf(formPost('/ciba/approve', { auth_req_id: 'a', csrf_token: 'x', decision: 'later' }));

    const response = await cibaApproveRoute.handlers.POST({ request, deps, edge });

    expect(response.status).toBe(400);
    expect(response.body).toContain('decision must be approve or deny');
  });
});
