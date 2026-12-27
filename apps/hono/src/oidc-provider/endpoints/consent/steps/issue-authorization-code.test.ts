import type { AuthTransaction } from '../../../core/index.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { providerDependencies } from '../../../../test-support/context.js';
import {
  REDIRECT_URI,
  TRANSACTION_ID,
  sampleTransaction,
  storeTransaction,
} from '../../../../test-support/screens.js';
import { createEmptyDatabase } from '../../../db/memory/database.js';
import { RESTRICTED_SCOPE_SUBJECTS } from '../../../scopes.js';
import { issueConsentedAuthorizationCode } from './issue-authorization-code.js';

const NOW_SECONDS = 1767225600; // 2026-01-01T00:00:00Z
const session = { subject: 'alice', authTime: NOW_SECONDS - 30, sessionId: 'sid-1' };

async function setUp(input: { authorizationCodeTtl?: number; scope?: string; cnf?: Record<string, string> } = {}) {
  const db = createEmptyDatabase();
  const sample = sampleTransaction({ scope: input.scope ?? 'openid profile', nonce: 'nonce-1', codeChallenge: 'challenge-1', codeChallengeMethod: 'S256' });
  const transaction = await storeTransaction(db, input.cnf === undefined ? sample : ({ ...sample, cnf: input.cnf } as AuthTransaction));
  const { deps } = await providerDependencies({
    db,
    options: {
      config: {
        issuer: 'https://op.example.com',
        ...(input.authorizationCodeTtl === undefined ? {} : { authorizationCodeTtl: input.authorizationCodeTtl }),
      },
    },
  });
  return { deps, db, transaction };
}

describe('issueConsentedAuthorizationCode', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(NOW_SECONDS * 1000));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  // OIDC Core 1.0 §3.1.2.5 / §3.1.3.1
  it('should store a code bound to the End-User, the session and the request', async () => {
    const { deps, db, transaction } = await setUp();

    const { authCodeData } = await issueConsentedAuthorizationCode(deps, TRANSACTION_ID, transaction, session);

    expect(db.codes.get(authCodeData.code)).toEqual({
      code: authCodeData.code,
      grantId: authCodeData.grantId,
      clientId: 'client-1',
      redirectUri: REDIRECT_URI,
      redirectUriExplicit: true,
      scope: ['openid', 'profile'],
      subject: 'alice',
      used: false,
      // OIDC Core 1.0 §3.1.3.1: short-lived, config.authorizationCodeTtl (300 seconds by default).
      expiresAt: NOW_SECONDS + 300,
      authTime: NOW_SECONDS - 30,
      nonce: 'nonce-1',
      codeChallenge: 'challenge-1',
      codeChallengeMethod: 'S256',
      sessionId: 'sid-1',
      transactionId: TRANSACTION_ID,
    });
  });

  // OIDC Core 1.0 §2: the token endpoint hands the amr of the login to the acrResolver.
  it('should keep the amr of the login methods with the code', async () => {
    const { deps, db, transaction } = await setUp();
    const loginMethods = [
      { method: 'password', amr: ['pwd'], time: NOW_SECONDS - 40 },
      { method: 'totp', amr: ['otp'], time: NOW_SECONDS - 30 },
    ];

    const { authCodeData } = await issueConsentedAuthorizationCode(deps, TRANSACTION_ID, transaction, {
      ...session,
      loginMethods,
    });

    expect(db.codes.get(authCodeData.code)).toMatchObject({ loginAmr: ['pwd', 'otp'] });
  });

  // RFC 9449 §10: the code of a request bound to a key (dpop_jkt) carries the key
  // of the transaction to the token endpoint.
  it('should carry the confirmation of the transaction into the stored code', async () => {
    const cnf = { jkt: 'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs' };
    const { deps, db, transaction } = await setUp({ cnf });

    const { authCodeData } = await issueConsentedAuthorizationCode(deps, TRANSACTION_ID, transaction, session);

    expect(db.codes.get(authCodeData.code)).toEqual({ ...authCodeData, cnf });
    expect(authCodeData).not.toHaveProperty('cnf');
  });

  it('should finish the transaction so that it cannot issue a second code', async () => {
    const { deps, db, transaction } = await setUp();

    await issueConsentedAuthorizationCode(deps, TRANSACTION_ID, transaction, session);

    expect(db.transactions.has('auth_txn:' + TRANSACTION_ID)).toBe(false);
  });

  it('should return the response parameters of the request and the granted scope', async () => {
    const { deps, transaction } = await setUp();

    const { responseParams, grantedScope } = await issueConsentedAuthorizationCode(deps, TRANSACTION_ID, transaction, session);

    expect(responseParams).toMatchObject({ redirectUri: REDIRECT_URI, state: 'state-1', clientId: 'client-1' });
    expect(grantedScope).toEqual(['openid', 'profile']);
  });

  it('should let the code live for config.authorizationCodeTtl seconds', async () => {
    const { deps, transaction } = await setUp({ authorizationCodeTtl: 60 });

    const { authCodeData } = await issueConsentedAuthorizationCode(deps, TRANSACTION_ID, transaction, session);

    expect(authCodeData.expiresAt).toBe(NOW_SECONDS + 60);
  });

  describe('Scope policy', () => {
    beforeEach(() => {
      RESTRICTED_SCOPE_SUBJECTS['reports.read'] = ['bob'];
    });
    afterEach(() => {
      delete RESTRICTED_SCOPE_SUBJECTS['reports.read'];
    });

    // RFC 6749 §3.3: a scope the End-User cannot hold narrows the grant instead of failing it.
    it('should issue the code for the scopes the End-User may be granted', async () => {
      const { deps, transaction } = await setUp({ scope: 'openid reports.read' });

      const { authCodeData, grantedScope } = await issueConsentedAuthorizationCode(
        deps,
        TRANSACTION_ID,
        transaction,
        session,
      );

      expect(grantedScope).toEqual(['openid']);
      expect(authCodeData.scope).toEqual(['openid']);
    });
  });
});
