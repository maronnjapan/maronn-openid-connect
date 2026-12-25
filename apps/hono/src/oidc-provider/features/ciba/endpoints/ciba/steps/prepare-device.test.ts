import {
  createInMemoryCibaAuthenticationRequestStore,
  createInMemoryCibaLoginTransactionStore,
} from '../../../request-store.js';
import { validateCibaLoginSubmission } from '../../../verification.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cookieValueOf,
  MISSING_LOGIN_METHODS,
  PASSWORD_ONLY,
  pendingCibaRecord,
  requestWith,
  SESSION_AUTH_TIME,
  signInBrowser,
} from '../../../../../../test-support/browser-flows.js';
import { providerDependencies } from '../../../../../../test-support/context.js';
import { totpLogin } from '../../../../../../test-support/login-methods.js';
import type { OidcProviderOptions } from '../../../../../app.js';
import { passwordLogin } from '../../../../../endpoints/login/password-login.js';
import { buildCibaLoginBindingCookie } from '../../../cookies.js';
import type { CibaOutcome } from '../outcome.js';
import { prepareCibaDevice } from './prepare-device.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');

/**
 * The dependencies of GET /ciba with fresh CIBA stores, and the Cookie header
 * of a browser holding alice's OP session, which says that she signed in with
 * a password when the provider has a loginPolicy.
 */
async function cibaDevice(options: Partial<OidcProviderOptions> = {}) {
  const { deps, stores } = await providerDependencies({ options });
  const session = await signInBrowser(stores, 'alice', SESSION_AUTH_TIME, options.loginPolicy && PASSWORD_ONLY);
  const requestStore = createInMemoryCibaAuthenticationRequestStore();
  const transactionStore = createInMemoryCibaLoginTransactionStore();
  return {
    deps: { ...deps, cibaAuthenticationRequestStore: requestStore, cibaLoginTransactionStore: transactionStore },
    sessionCookie: session.cookie,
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
    const { deps, sessionCookie, requestStore } = await cibaDevice();
    const record = pendingCibaRecord();
    await requestStore.save(record);

    expect(await prepareCibaDevice(deps, requestWith(sessionCookie))).toEqual({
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
    const { deps, transactionStore } = await cibaDevice();

    const outcome = await prepareCibaDevice(deps, requestWith(null));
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

  it('should answer the 403 error when no pending request can be approved with the methods of the session', async () => {
    const { deps, sessionCookie, requestStore } = await cibaDevice({
      loginMethods: [passwordLogin, totpLogin({})],
      loginPolicy: () => ({ next: ['totp'] }),
    });
    await requestStore.save(pendingCibaRecord());

    expect(await prepareCibaDevice(deps, requestWith(sessionCookie))).toEqual(MISSING_LOGIN_METHODS);
  });

  // This screen signs in with a password only.
  it('should answer the 403 error without an OP session when the provider has no password login', async () => {
    const { deps } = await cibaDevice({ loginMethods: [totpLogin({})] });

    expect(await prepareCibaDevice(deps, requestWith(null))).toEqual(MISSING_LOGIN_METHODS);
  });

  it('should treat a session cookie whose session is gone as no OP session', async () => {
    const { deps } = await cibaDevice();

    expect(await prepareCibaDevice(deps, requestWith('session_id=ended-session'))).toMatchObject({ kind: 'login' });
  });
});
