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
import { buildClearedDeviceBindingCookie, buildDeviceBindingCookie } from '../../../cookies.js';
import { InMemoryDeviceAuthorizationStore } from '../../../store.js';
import { submitDeviceDecision } from './submit-decision.js';

/**
 * A pending record whose binding was issued, the dependencies of POST
 * /device/approve on its store, and the Cookie header of a browser with
 * alice's OP session of a password login (unless signedIn is false) and the
 * binding cookie (unless binding is false).
 */
async function decisionSubmission(input: { signedIn?: boolean; binding?: boolean; loginPolicy?: LoginPolicy } = {}) {
  const { deps, db, stores } = await providerDependencies({
    options: { loginMethods: [passwordLogin, totpLogin({})], loginPolicy: input.loginPolicy },
  });
  const session = await signInBrowser(stores, 'alice', SESSION_AUTH_TIME, PASSWORD_ONLY);
  const store = new InMemoryDeviceAuthorizationStore();
  const record = pendingDeviceRecord({ scope: ['openid', 'email'] });
  await store.save(record);
  const { bindingSecret, csrfToken } = await issueVerificationBinding(record, store);
  const cookies = [
    ...(input.signedIn === false ? [] : [session.cookie]),
    ...(input.binding === false ? [] : [cookieHeaderOf([buildDeviceBindingCookie('BCDFGHJK', bindingSecret, 600)])]),
  ];
  return {
    deps: { ...deps, deviceAuthorizationStore: store },
    db,
    stores,
    record,
    csrfToken,
    cookie: cookies.join('; '),
  };
}

describe('submitDeviceDecision', () => {
  it('should answer invalid_user_code when the code matches no pending record', async () => {
    const { deps, cookie, csrfToken } = await decisionSubmission();

    expect(
      await submitDeviceDecision(deps, { ...requestWith(cookie), userCode: 'ZZZZ-ZZZZ', csrfToken, decision: 'approve' }),
    ).toEqual({ kind: 'invalid_user_code', userCode: 'ZZZZ-ZZZZ' });
  });

  // The session can end between the approval screen and the approval.
  it('should ask for a login that comes back to the approval screen without an OP session', async () => {
    const { deps, stores, cookie, record, csrfToken } = await decisionSubmission({ signedIn: false });

    const login = (await submitDeviceDecision(deps, {
      ...requestWith(cookie),
      userCode: 'BCDF-GHJK',
      csrfToken,
      decision: 'approve',
    })) as LoginRedirection;

    expect(login.kind).toBe('login');
    expect(await stores.transactionStore.get('auth_txn:' + login.transactionId)).toMatchObject({
      clientId: 'device-client',
      returnTo: '/device/approve?user_code=BCDF-GHJK',
    });
    expect(record.status).toBe('pending');
  });

  // RFC 8628 §5.4: without the binding cookie a forged approval (consent coercion) is refused.
  it('should answer a 403 error and leave the record pending without the binding cookie', async () => {
    const { deps, cookie, record, csrfToken } = await decisionSubmission({ binding: false });

    expect(
      await submitDeviceDecision(deps, { ...requestWith(cookie), userCode: 'BCDF-GHJK', csrfToken, decision: 'approve' }),
    ).toEqual({ kind: 'error', error: 'Device verification binding is missing', statusCode: 403 });
    expect(record.status).toBe('pending');
  });

  it('should answer a 403 error when the csrf_token does not match the record', async () => {
    const { deps, cookie, record } = await decisionSubmission();

    expect(
      await submitDeviceDecision(deps, { ...requestWith(cookie), userCode: 'BCDF-GHJK', csrfToken: 'forged', decision: 'approve' }),
    ).toEqual({ kind: 'error', error: 'CSRF token mismatch', statusCode: 403 });
    expect(record.status).toBe('pending');
  });

  // RFC 8628 §3.3 / §3.5: the device receives tokens for the approved record on its next poll.
  it('should approve the record for the session user, record the consent and clear the binding cookie', async () => {
    const { deps, db, stores, cookie, record, csrfToken } = await decisionSubmission();

    const outcome = await submitDeviceDecision(deps, {
      ...requestWith(cookie),
      userCode: 'BCDF-GHJK',
      csrfToken,
      decision: 'approve',
    });

    expect(outcome).toEqual({
      kind: 'completed',
      approved: true,
      clientId: 'device-client',
      cookies: [buildClearedDeviceBindingCookie('BCDFGHJK')],
    });
    expect(record).toMatchObject({
      status: 'approved',
      subject: 'alice',
      authTime: SESSION_AUTH_TIME,
      amr: ['pwd'],
      approvedScope: ['openid', 'email'],
      bindingHash: null,
      csrfToken: null,
    });
    expect(record.grantId).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // OIDC Core 1.0 §3.1.2.4: a later authorization code flow skips the consent screen.
    expect(await stores.consentStore.hasConsent('alice', 'device-client', ['openid', 'email'])).toBe(true);
    expect([...(db.consentGrants.get('alice')?.get('device-client') ?? [])]).toEqual([record.grantId]);
  });

  it('should deny the record for any decision other than approve and record no consent', async () => {
    const { deps, stores, cookie, record, csrfToken } = await decisionSubmission();

    const outcome = await submitDeviceDecision(deps, { ...requestWith(cookie), userCode: 'BCDF-GHJK', csrfToken, decision: 'deny' });

    expect(outcome).toEqual({
      kind: 'completed',
      approved: false,
      clientId: 'device-client',
      cookies: [buildClearedDeviceBindingCookie('BCDFGHJK')],
    });
    expect(record).toMatchObject({ status: 'denied', bindingHash: null, csrfToken: null });
    expect(await stores.consentStore.hasConsent('alice', 'device-client', ['openid'])).toBe(false);
  });

  describe('With a loginPolicy', () => {
    it('should approve the record when the login methods of the session satisfy the policy', async () => {
      const loginPolicy = vi.fn((_input: LoginPolicyInput) => ({ complete: true }) as const);
      const { deps, cookie, record, csrfToken } = await decisionSubmission({ loginPolicy });

      const outcome = await submitDeviceDecision(deps, {
        ...requestWith(cookie),
        userCode: 'BCDF-GHJK',
        csrfToken,
        decision: 'approve',
      });

      expect(outcome).toMatchObject({ kind: 'completed', approved: true });
      expect(record.status).toBe('approved');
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

    it('should ask for the method the session lacks and leave the record pending', async () => {
      const { deps, stores, cookie, record, csrfToken } = await decisionSubmission({
        loginPolicy: () => ({ next: ['totp'] }),
      });

      const login = (await submitDeviceDecision(deps, {
        ...requestWith(cookie),
        userCode: 'BCDF-GHJK',
        csrfToken,
        decision: 'approve',
      })) as LoginRedirection;

      expect(login.kind).toBe('login');
      expect(await stores.transactionStore.get('auth_txn:' + login.transactionId)).toMatchObject({
        loginProgress: { subject: 'alice', completed: PASSWORD_ONLY, next: ['totp'] },
      });
      expect(record.status).toBe('pending');
      expect(await stores.consentStore.hasConsent('alice', 'device-client', ['openid'])).toBe(false);
    });

    // A denial gives nothing away, so it asks for no login.
    it('should deny the record without an OP session and without asking the policy', async () => {
      const loginPolicy = vi.fn(() => ({ next: ['totp'] }));
      const { deps, cookie, record, csrfToken } = await decisionSubmission({ signedIn: false, loginPolicy });

      expect(
        await submitDeviceDecision(deps, { ...requestWith(cookie), userCode: 'BCDF-GHJK', csrfToken, decision: 'deny' }),
      ).toMatchObject({ kind: 'completed', approved: false });
      expect(record.status).toBe('denied');
      expect(loginPolicy).not.toHaveBeenCalled();
    });
  });
});
