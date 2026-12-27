import { issueVerificationBinding } from '@maronn-openid-connect/experimental/device-authorization-grant';
import { describe, expect, it, vi } from 'vitest';
import {
  cookieHeaderOf,
  PASSWORD_ONLY,
  pendingDeviceRecord,
  requestWith,
  SESSION_AUTH_TIME,
  signInBrowser,
} from '../../../../../../test-support/browser-flows.js';
import { providerDependencies } from '../../../../../../test-support/context.js';
import { totpLogin } from '../../../../../../test-support/login-methods.js';
import { passwordLogin } from '../../../../../endpoints/login/password-login.js';
import type { LoginPolicy, LoginPolicyInput } from '../../../../../login-policy.js';
import type { LoginRedirection } from '../../../../../screen-login.js';
import { buildDeviceBindingCookie } from '../../../cookies.js';
import { InMemoryDeviceAuthorizationStore } from '../../../store.js';
import { prepareDeviceApproval } from './prepare-approval.js';

/**
 * A pending record whose code this browser entered, the dependencies of GET
 * /device/approve on its store, and the Cookie header of the browser: the
 * binding cookie (unless binding is false) and, with signedIn, alice's OP
 * session of a password login.
 */
async function enteredCode(input: { signedIn?: boolean; binding?: boolean; loginPolicy?: LoginPolicy } = {}) {
  const { deps, stores } = await providerDependencies({
    options: { loginMethods: [passwordLogin, totpLogin({})], loginPolicy: input.loginPolicy },
  });
  const session = await signInBrowser(stores, 'alice', SESSION_AUTH_TIME, PASSWORD_ONLY);
  const store = new InMemoryDeviceAuthorizationStore();
  const record = pendingDeviceRecord({ scope: ['openid', 'email'] });
  await store.save(record);
  const { bindingSecret } = await issueVerificationBinding(record, store);
  const cookies = [
    ...(input.signedIn ? [session.cookie] : []),
    ...(input.binding === false ? [] : [cookieHeaderOf([buildDeviceBindingCookie('BCDFGHJK', bindingSecret, 600)])]),
  ];
  return { deps: { ...deps, deviceAuthorizationStore: store }, stores, record, cookie: cookies.join('; ') };
}

describe('prepareDeviceApproval', () => {
  it('should answer invalid_user_code when the code matches no pending record', async () => {
    const { deps, cookie } = await enteredCode({ signedIn: true });

    expect(await prepareDeviceApproval(deps, { ...requestWith(cookie), userCode: 'ZZZZ-ZZZZ' })).toEqual({
      kind: 'invalid_user_code',
      userCode: 'ZZZZ-ZZZZ',
    });
  });

  // RFC 8628 §5.4: the approval screen opens only in the browser the code was entered in.
  it('should answer a 403 error without the binding cookie, before it asks for a login', async () => {
    const { deps, cookie } = await enteredCode({ binding: false });

    expect(await prepareDeviceApproval(deps, { ...requestWith(cookie), userCode: 'BCDF-GHJK' })).toEqual({
      kind: 'error',
      error: 'Device verification binding is missing',
      statusCode: 403,
    });
  });

  // RFC 8628 §3.3: the authorization server authenticates the End-User before the approval.
  it('should ask for a login that comes back to this screen when the browser has no OP session', async () => {
    const { deps, stores, cookie, record } = await enteredCode();

    const login = (await prepareDeviceApproval(deps, {
      ...requestWith(cookie),
      userCode: 'BCDF-GHJK',
    })) as LoginRedirection;

    expect(login.kind).toBe('login');
    expect(await stores.transactionStore.get('auth_txn:' + login.transactionId)).toMatchObject({
      clientId: 'device-client',
      scope: 'openid email',
      returnTo: '/device/approve?user_code=BCDF-GHJK',
    });
    expect(record.status).toBe('pending');
  });

  it('should describe the approval screen of the client when the browser has an OP session', async () => {
    const { deps, cookie, record } = await enteredCode({ signedIn: true });

    expect(await prepareDeviceApproval(deps, { ...requestWith(cookie), userCode: 'BCDF-GHJK' })).toEqual({
      kind: 'approval',
      userCode: 'BCDF-GHJK',
      csrfToken: record.csrfToken,
      clientId: 'device-client',
      scopes: ['openid', 'email'],
    });
  });

  describe('With a loginPolicy', () => {
    it('should describe the approval screen when the login methods of the session satisfy the policy', async () => {
      const loginPolicy = vi.fn((_input: LoginPolicyInput) => ({ complete: true }) as const);
      const { deps, cookie } = await enteredCode({ signedIn: true, loginPolicy });

      expect(await prepareDeviceApproval(deps, { ...requestWith(cookie), userCode: 'BCDF-GHJK' })).toMatchObject({
        kind: 'approval',
      });
      expect(loginPolicy.mock.calls).toEqual([
        [
          {
            subject: 'alice',
            completed: PASSWORD_ONLY,
            clientId: 'device-client',
            scopes: ['openid', 'email'],
            requestedAcrValues: undefined,
            request: { cookie },
          },
        ],
      ]);
    });

    it('should ask only for the method the session lacks', async () => {
      const { deps, stores, cookie } = await enteredCode({ signedIn: true, loginPolicy: () => ({ next: ['totp'] }) });

      const login = (await prepareDeviceApproval(deps, {
        ...requestWith(cookie),
        userCode: 'BCDF-GHJK',
      })) as LoginRedirection;

      expect(login.kind).toBe('login');
      expect(await stores.transactionStore.get('auth_txn:' + login.transactionId)).toMatchObject({
        loginProgress: { subject: 'alice', completed: PASSWORD_ONLY, next: ['totp'] },
      });
    });
  });
});
