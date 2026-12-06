import { createInMemoryCibaAuthenticationRequestStore } from '@maronn-openid-connect/experimental/ciba';
import { describe, expect, it } from 'vitest';
import { pendingCibaRecord, SESSION_AUTH_TIME, signInBrowser } from '../../../../../../test-support/browser-flows.js';
import { providerDependencies } from '../../../../../../test-support/context.js';
import { submitCibaDecision } from './submit-decision.js';

/**
 * A pending request for subject (alice by default) whose csrf_token the
 * listing issued, the dependencies of POST /ciba/approve with a fresh request
 * store, and the Cookie header of a browser with alice's OP session (none
 * when signedIn is false).
 */
async function decisionDependencies(input: { signedIn?: boolean; subject?: string } = {}) {
  const { deps, db, stores } = await providerDependencies();
  const session = await signInBrowser(stores, 'alice');
  const store = createInMemoryCibaAuthenticationRequestStore();
  const record = pendingCibaRecord({ subject: input.subject ?? 'alice', csrfToken: 'csrf-1' });
  await store.save(record);
  return {
    deps: { ...deps, cibaAuthenticationRequestStore: store },
    browser: { cookie: input.signedIn === false ? null : session.cookie },
    db,
    stores,
    record,
  };
}

describe('submitCibaDecision', () => {
  it('should answer session_required and leave the request pending without an OP session', async () => {
    const { deps, browser, record } = await decisionDependencies({ signedIn: false });

    expect(await submitCibaDecision(deps, browser, { authReqId: record.authReqId, csrfToken: 'csrf-1', decision: 'approve' })).toEqual({
      kind: 'session_required',
    });
    expect(record.status).toBe('pending');
  });

  it('should answer invalid_decision for a decision that is neither approve nor deny', async () => {
    const { deps, browser, record } = await decisionDependencies();

    expect(await submitCibaDecision(deps, browser, { authReqId: record.authReqId, csrfToken: 'csrf-1', decision: 'maybe' })).toEqual({
      kind: 'invalid_decision',
    });
    expect(record.status).toBe('pending');
  });

  // CIBA Core 1.0 §11: the client receives tokens for the approved request on its next poll.
  it('should approve the request with the session auth_time, record the consent and the grant', async () => {
    const { deps, browser, db, stores, record } = await decisionDependencies();

    expect(await submitCibaDecision(deps, browser, { authReqId: record.authReqId, csrfToken: 'csrf-1', decision: 'approve' })).toEqual({
      kind: 'completed',
      approved: true,
      clientId: 'ciba-client',
    });
    expect(record).toMatchObject({
      status: 'approved',
      authTime: SESSION_AUTH_TIME,
      approvedScope: ['openid', 'profile'],
      csrfToken: null,
    });
    expect(record.grantId).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // OIDC Core 1.0 §3.1.2.4: a later authorization code flow skips the consent screen.
    expect(await stores.consentStore.hasConsent('alice', 'ciba-client', ['openid', 'profile'])).toBe(true);
    expect([...(db.consentGrants.get('alice')?.get('ciba-client') ?? [])]).toEqual([record.grantId]);
  });

  it('should deny the request and record no consent', async () => {
    const { deps, browser, stores, record } = await decisionDependencies();

    expect(await submitCibaDecision(deps, browser, { authReqId: record.authReqId, csrfToken: 'csrf-1', decision: 'deny' })).toEqual({
      kind: 'completed',
      approved: false,
      clientId: 'ciba-client',
    });
    expect(record).toMatchObject({ status: 'denied', csrfToken: null });
    expect(await stores.consentStore.hasConsent('alice', 'ciba-client', ['openid'])).toBe(false);
  });

  // The approval is bound to the OP session: another user's request cannot be decided.
  it("should answer a 403 error and leave another user's request pending", async () => {
    const { deps, browser, record } = await decisionDependencies({ subject: 'bob' });

    expect(await submitCibaDecision(deps, browser, { authReqId: record.authReqId, csrfToken: 'csrf-1', decision: 'approve' })).toEqual({
      kind: 'error',
      error: 'The authentication request could not be verified',
      statusCode: 403,
    });
    expect(record.status).toBe('pending');
  });

  it('should answer a 403 error when the csrf_token does not match the request', async () => {
    const { deps, browser, record } = await decisionDependencies();

    expect(await submitCibaDecision(deps, browser, { authReqId: record.authReqId, csrfToken: 'forged', decision: 'deny' })).toEqual({
      kind: 'error',
      error: 'The authentication request could not be verified',
      statusCode: 403,
    });
    expect(record.status).toBe('pending');
  });
});
