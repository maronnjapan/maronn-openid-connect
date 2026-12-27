import { createInMemoryCibaAuthenticationRequestStore } from '../../../request-store.js';
import { describe, expect, it, vi } from 'vitest';
import {
  PASSWORD_ONLY,
  pendingCibaRecord,
  SESSION_AUTH_TIME,
  signInBrowser,
} from '../../../../../../test-support/browser-flows.js';
import { providerDependencies, TEST_ISSUER } from '../../../../../../test-support/context.js';
import { totpLogin } from '../../../../../../test-support/login-methods.js';
import { passwordLogin } from '../../../../../endpoints/login/password-login.js';
import type { LoginPolicy, LoginPolicyInput } from '../../../../../login-policy.js';
import type { LoginRedirection } from '../../../../../screen-login.js';
import type { CibaDecisionSubmission } from '../outcome.js';
import { submitCibaDecision } from './submit-decision.js';

/**
 * A pending request for alice whose csrf_token the listing issued, the
 * dependencies of POST /ciba/approve, and the approval of that request as a
 * browser with alice's OP session of a password login submits it (without a
 * Cookie header when signedIn is false).
 */
async function pendingDecision(input: { signedIn?: boolean; subject?: string; loginPolicy?: LoginPolicy } = {}) {
  const { deps, db, stores } = await providerDependencies({
    options: { loginMethods: [passwordLogin, totpLogin({})], loginPolicy: input.loginPolicy },
  });
  const session = await signInBrowser(stores, 'alice', SESSION_AUTH_TIME, PASSWORD_ONLY);
  const store = createInMemoryCibaAuthenticationRequestStore();
  const record = pendingCibaRecord({ subject: input.subject ?? 'alice', csrfToken: 'csrf-1' });
  await store.save(record);
  const approval: CibaDecisionSubmission = {
    request: { cookie: input.signedIn === false ? null : session.cookie },
    authReqId: record.authReqId,
    csrfToken: 'csrf-1',
    decision: 'approve',
  };
  return { deps: { ...deps, cibaAuthenticationRequestStore: store }, approval, db, stores, record };
}

describe('submitCibaDecision', () => {
  // The session can end between the list and the decision.
  it.each(['approve', 'deny'])('should ask for a login that comes back to the list to %s without an OP session', async (decision) => {
    const { deps, approval, stores, record } = await pendingDecision({ signedIn: false });

    const login = (await submitCibaDecision(deps, { ...approval, decision })) as LoginRedirection;

    expect(login.kind).toBe('login');
    expect(await stores.transactionStore.get('auth_txn:' + login.transactionId)).toMatchObject({
      clientId: TEST_ISSUER,
      returnTo: '/ciba',
    });
    expect(record.status).toBe('pending');
  });

  it('should answer invalid_decision for a decision that is neither approve nor deny', async () => {
    const { deps, approval, record } = await pendingDecision();

    expect(await submitCibaDecision(deps, { ...approval, decision: 'maybe' })).toEqual({ kind: 'invalid_decision' });
    expect(record.status).toBe('pending');
  });

  // CIBA Core 1.0 §11: the client receives tokens for the approved request on its next poll.
  it('should approve the request with the session auth_time, record the consent and the grant', async () => {
    const { deps, approval, db, stores, record } = await pendingDecision();

    expect(await submitCibaDecision(deps, approval)).toEqual({
      kind: 'completed',
      approved: true,
      clientId: 'ciba-client',
    });
    expect(record).toMatchObject({
      status: 'approved',
      authTime: SESSION_AUTH_TIME,
      amr: ['pwd'],
      approvedScope: ['openid', 'profile'],
      csrfToken: null,
    });
    expect(record.grantId).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // OIDC Core 1.0 §3.1.2.4: a later authorization code flow skips the consent screen.
    expect(await stores.consentStore.hasConsent('alice', 'ciba-client', ['openid', 'profile'])).toBe(true);
    expect([...(db.consentGrants.get('alice')?.get('ciba-client') ?? [])]).toEqual([record.grantId]);
  });

  it('should deny the request and record no consent', async () => {
    const { deps, approval, stores, record } = await pendingDecision();

    expect(await submitCibaDecision(deps, { ...approval, decision: 'deny' })).toEqual({
      kind: 'completed',
      approved: false,
      clientId: 'ciba-client',
    });
    expect(record).toMatchObject({ status: 'denied', csrfToken: null });
    expect(await stores.consentStore.hasConsent('alice', 'ciba-client', ['openid'])).toBe(false);
  });

  // The approval is bound to the OP session: another user's request cannot be decided.
  it("should answer a 403 error and leave another user's request pending", async () => {
    const { deps, approval, record } = await pendingDecision({ subject: 'bob' });

    expect(await submitCibaDecision(deps, approval)).toEqual({
      kind: 'error',
      error: 'The authentication request could not be verified',
      statusCode: 403,
    });
    expect(record.status).toBe('pending');
  });

  it('should answer a 403 error when the csrf_token does not match the request', async () => {
    const { deps, approval, record } = await pendingDecision();

    expect(await submitCibaDecision(deps, { ...approval, csrfToken: 'forged', decision: 'deny' })).toEqual({
      kind: 'error',
      error: 'The authentication request could not be verified',
      statusCode: 403,
    });
    expect(record.status).toBe('pending');
  });

  describe('With a loginPolicy', () => {
    /** A policy that asks for a TOTP code for the client of the request. */
    const totpForTheClient = () =>
      vi.fn(({ clientId }: LoginPolicyInput) =>
        clientId === 'ciba-client' ? { next: ['totp'] } : ({ complete: true } as const),
      );

    it('should approve the request when the login methods of the session satisfy the policy', async () => {
      const loginPolicy = vi.fn((_input: LoginPolicyInput) => ({ complete: true }) as const);
      const { deps, approval, record } = await pendingDecision({ loginPolicy });

      expect(await submitCibaDecision(deps, approval)).toMatchObject({ kind: 'completed', approved: true });
      expect(record.status).toBe('approved');
      const asked = { subject: 'alice', completed: PASSWORD_ONLY, requestedAcrValues: undefined, request: approval.request };
      expect(loginPolicy.mock.calls).toEqual([
        [{ ...asked, clientId: TEST_ISSUER, scopes: [] }],
        [{ ...asked, clientId: 'ciba-client', scopes: ['openid', 'profile'] }],
      ]);
    });

    it('should ask for the method the session lacks and leave the request pending', async () => {
      const { deps, approval, stores, record } = await pendingDecision({ loginPolicy: totpForTheClient() });

      const login = (await submitCibaDecision(deps, approval)) as LoginRedirection;

      expect(login.kind).toBe('login');
      expect(await stores.transactionStore.get('auth_txn:' + login.transactionId)).toMatchObject({
        clientId: 'ciba-client',
        returnTo: '/ciba',
        loginProgress: { subject: 'alice', completed: PASSWORD_ONLY, next: ['totp'] },
      });
      expect(record.status).toBe('pending');
      expect(await stores.consentStore.hasConsent('alice', 'ciba-client', ['openid'])).toBe(false);
    });

    // A denial gives nothing away, so it asks for no further method.
    it('should deny the request without the method the client needs', async () => {
      const { deps, approval, record } = await pendingDecision({ loginPolicy: totpForTheClient() });

      expect(await submitCibaDecision(deps, { ...approval, decision: 'deny' })).toMatchObject({ approved: false });
      expect(record.status).toBe('denied');
    });

    it("should not ask the policy about another user's request", async () => {
      const loginPolicy = totpForTheClient();
      const { deps, approval } = await pendingDecision({ subject: 'bob', loginPolicy });

      expect(await submitCibaDecision(deps, approval)).toMatchObject({
        error: 'The authentication request could not be verified',
        statusCode: 403,
      });
      expect(loginPolicy.mock.calls.map(([{ clientId }]) => clientId)).toEqual([TEST_ISSUER]);
    });
  });
});
