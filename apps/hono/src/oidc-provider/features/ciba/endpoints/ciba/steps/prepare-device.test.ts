import {
  createInMemoryCibaAuthenticationRequestStore,
  createInMemoryCibaLoginTransactionStore,
  validateCibaLoginSubmission,
} from '@maronn-openid-connect/experimental/ciba';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cookieValueOf, pendingCibaRecord, signInBrowser } from '../../../../../../test-support/browser-flows.js';
import { providerDependencies } from '../../../../../../test-support/context.js';
import { buildCibaLoginBindingCookie } from '../../../cookies.js';
import type { CibaOutcome } from '../outcome.js';
import { prepareCibaDevice } from './prepare-device.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');

/**
 * The dependencies of GET /ciba with fresh CIBA stores, and the Cookie header
 * cookieOf makes of the session cookie of alice's OP session.
 */
async function cibaDependencies(cookieOf: (sessionCookie: string) => string) {
  const { deps, stores } = await providerDependencies();
  const session = await signInBrowser(stores, 'alice');
  const requestStore = createInMemoryCibaAuthenticationRequestStore();
  const transactionStore = createInMemoryCibaLoginTransactionStore();
  return {
    deps: { ...deps, cibaAuthenticationRequestStore: requestStore, cibaLoginTransactionStore: transactionStore },
    browser: { cookie: cookieOf(session.cookie) },
    requestStore,
    transactionStore,
  };
}

describe('prepareCibaDevice', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("should list the signed-in user's pending requests without setting a cookie", async () => {
    const { deps, browser, requestStore } = await cibaDependencies((sessionCookie) => sessionCookie);
    const record = pendingCibaRecord();
    await requestStore.save(record);

    expect(await prepareCibaDevice(deps, browser)).toEqual({
      kind: 'pending_requests',
      requests: [
        {
          authReqId: record.authReqId,
          clientId: 'ciba-client',
          scopes: ['openid', 'profile'],
          bindingMessage: undefined,
          expiresInSeconds: 120,
          csrfToken: record.csrfToken,
        },
      ],
      cookies: [],
    });
  });

  // The binding cookie is what stops a forged sign-in (login CSRF).
  it('should start a login transaction bound to this browser when there is no OP session', async () => {
    const { deps, browser, transactionStore } = await cibaDependencies(() => '');

    const outcome = await prepareCibaDevice(deps, browser);
    const login = outcome as Extract<CibaOutcome, { kind: 'login' }>;
    const bindingSecret = cookieValueOf(login.cookies[0] ?? '', 'oidc_ciba_login_' + login.loginTransactionId) ?? '';

    expect(outcome).toEqual({
      kind: 'login',
      loginTransactionId: login.loginTransactionId,
      csrfToken: login.csrfToken,
      cookies: [buildCibaLoginBindingCookie(login.loginTransactionId, bindingSecret, 600)],
    });
    await expect(
      validateCibaLoginSubmission({
        transactionId: login.loginTransactionId,
        csrfToken: login.csrfToken,
        bindingSecret,
        store: transactionStore,
      }),
    ).resolves.toMatchObject({ id: login.loginTransactionId, loginAttempts: 0 });
  });

  it('should treat a session cookie whose session is gone as no OP session', async () => {
    const { deps, browser } = await cibaDependencies(() => 'session_id=ended-session');

    expect(await prepareCibaDevice(deps, browser)).toMatchObject({ kind: 'login' });
  });
});
