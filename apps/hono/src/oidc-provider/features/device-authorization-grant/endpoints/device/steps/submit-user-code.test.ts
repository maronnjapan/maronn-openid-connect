import { validateVerificationBinding } from '@maronn-openid-connect/experimental/device-authorization-grant';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cookieValueOf,
  MISSING_LOGIN_METHODS,
  PASSWORD_ONLY,
  pendingDeviceRecord,
  requestWith,
  SESSION_AUTH_TIME,
  signInBrowser,
} from '../../../../../../test-support/browser-flows.js';
import { providerDependencies } from '../../../../../../test-support/context.js';
import { totpLogin } from '../../../../../../test-support/login-methods.js';
import type { OidcProviderOptions } from '../../../../../app.js';
import { passwordLogin } from '../../../../../endpoints/login/password-login.js';
import { buildDeviceBindingCookie } from '../../../cookies.js';
import { InMemoryDeviceAuthorizationStore } from '../../../store.js';
import type { DeviceOutcome } from '../outcome.js';
import { submitDeviceUserCode } from './submit-user-code.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');

/**
 * The dependencies of POST /device on a fresh device store, and the Cookie
 * header of a browser signed in as alice (null when it is not: the browser
 * then sends no Cookie header). The session says that she signed in with a
 * password when the provider has a loginPolicy.
 */
async function deviceSubmission(input: { signedIn: boolean; options?: Partial<OidcProviderOptions> }) {
  const { deps, stores } = await providerDependencies({ options: input.options });
  const loginMethods = input.options?.loginPolicy && PASSWORD_ONLY;
  const session = await signInBrowser(stores, 'alice', SESSION_AUTH_TIME, loginMethods);
  const store = new InMemoryDeviceAuthorizationStore();
  return {
    deps: { ...deps, deviceAuthorizationStore: store },
    store,
    cookie: input.signedIn ? session.cookie : null,
  };
}

describe('submitDeviceUserCode', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // RFC 8628 §5.1: unknown, used and expired codes share one reason-free answer.
  describe('No match', () => {
    it('should answer invalid_user_code with the submitted code when no record matches', async () => {
      const { deps, cookie } = await deviceSubmission({ signedIn: false });

      expect(await submitDeviceUserCode(deps, { ...requestWith(cookie), userCode: 'ZZZZ-ZZZZ' })).toEqual({
        kind: 'invalid_user_code',
        userCode: 'ZZZZ-ZZZZ',
      });
    });

    it('should answer invalid_user_code for a record that is no longer pending', async () => {
      const { deps, store, cookie } = await deviceSubmission({ signedIn: false });
      await store.save(pendingDeviceRecord({ status: 'approved' }));

      expect(await submitDeviceUserCode(deps, { ...requestWith(cookie), userCode: 'BCDF-GHJK' })).toEqual({
        kind: 'invalid_user_code',
        userCode: 'BCDF-GHJK',
      });
    });

    it('should answer invalid_user_code for an expired record', async () => {
      const { deps, store, cookie } = await deviceSubmission({ signedIn: false });
      await store.save(pendingDeviceRecord({ expiresAt: new Date(NOW.getTime() - 1) }));

      expect(await submitDeviceUserCode(deps, { ...requestWith(cookie), userCode: 'BCDF-GHJK' })).toEqual({
        kind: 'invalid_user_code',
        userCode: 'BCDF-GHJK',
      });
    });
  });

  describe('Match', () => {
    // RFC 8628 §3.3: without an OP session the End-User signs in next.
    it('should answer login with the csrf_token and a binding cookie that validates against the record', async () => {
      const { deps, store, cookie } = await deviceSubmission({ signedIn: false });
      const record = pendingDeviceRecord();
      await store.save(record);

      const outcome = await submitDeviceUserCode(deps, { ...requestWith(cookie), userCode: 'BCDF-GHJK' });
      const [bindingCookie = ''] = (outcome as Extract<DeviceOutcome, { kind: 'login' }>).cookies;
      const bindingSecret = cookieValueOf(bindingCookie, 'oidc_device_BCDFGHJK') ?? '';

      expect(outcome).toEqual({
        kind: 'login',
        userCode: 'BCDF-GHJK',
        csrfToken: record.csrfToken,
        cookies: [buildDeviceBindingCookie('BCDFGHJK', bindingSecret, 600)],
      });
      expect(record.csrfToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
      await expect(validateVerificationBinding(record, bindingSecret)).resolves.toBeUndefined();
    });

    // RFC 8628 §6.1: case and separators are not forced on the End-User.
    it('should match a code typed in lower case with a space instead of the hyphen', async () => {
      const { deps, store, cookie } = await deviceSubmission({ signedIn: false });
      await store.save(pendingDeviceRecord());

      expect(await submitDeviceUserCode(deps, { ...requestWith(cookie), userCode: 'bcdf ghjk' })).toMatchObject({
        kind: 'login',
        userCode: 'BCDF-GHJK',
      });
    });

    it('should answer approval with the client and scopes when the browser has an OP session', async () => {
      const { deps, store, cookie } = await deviceSubmission({ signedIn: true });
      const record = pendingDeviceRecord({ scope: ['openid', 'email'] });
      await store.save(record);

      const outcome = await submitDeviceUserCode(deps, { ...requestWith(cookie), userCode: 'BCDF-GHJK' });

      expect(outcome).toMatchObject({
        kind: 'approval',
        userCode: 'BCDF-GHJK',
        csrfToken: record.csrfToken,
        clientId: 'device-client',
        scopes: ['openid', 'email'],
      });
      expect((outcome as Extract<DeviceOutcome, { kind: 'approval' }>).cookies).toHaveLength(1);
    });
  });

  describe('Login methods', () => {
    it.each<[string, Partial<OidcProviderOptions>, string]>([
      ['answer approval when the policy accepts the login methods of the session', { loginPolicy: () => ({ complete: true }) }, 'approval'],
      [
        'answer the 403 error when the session lacks a method the policy asks for',
        { loginMethods: [passwordLogin, totpLogin({})], loginPolicy: () => ({ next: ['totp'] }) },
        'error',
      ],
    ])('should %s', async (_name, options, kind) => {
      const { deps, store, cookie } = await deviceSubmission({ signedIn: true, options });
      await store.save(pendingDeviceRecord());

      const outcome = await submitDeviceUserCode(deps, { ...requestWith(cookie), userCode: 'BCDF-GHJK' });

      expect(outcome).toMatchObject(kind === 'error' ? MISSING_LOGIN_METHODS : { kind });
    });

    // The device screen signs in with a password only.
    it('should answer the 403 error without an OP session when the provider has no password login', async () => {
      const { deps, store, cookie } = await deviceSubmission({
        signedIn: false,
        options: { loginMethods: [totpLogin({})] },
      });
      await store.save(pendingDeviceRecord());

      expect(await submitDeviceUserCode(deps, { ...requestWith(cookie), userCode: 'BCDF-GHJK' })).toEqual(
        MISSING_LOGIN_METHODS,
      );
    });
  });
});
