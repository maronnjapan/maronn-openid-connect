import { createAuthTransaction, type AuthorizationResponseType, type AuthTransaction } from '@maronn-openid-connect/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { providerDependencies } from '../../../../../test-support/dependencies';
import { decodeJwt } from '../../../../../test-support/jwt';
import type { RegisteredClient } from '../../../config';
import { buildClearedTransactionCookie } from '../../../cookies';
import { createDatabase, registerClient } from '../../../db';
import type { ConsentOutcome } from '../../../endpoints/consent/screen';
import { resolvers, stores } from '../../../provider';
import { issueImplicitConsentResponse } from './issue-implicit-response';

// provider.ts keeps its clients and stores in the key-value store of db/ (in
// memory for the tests, vitest.config.ts) for the whole file, so every test
// uses a transaction and an End-User of its own.

const ISSUER = 'https://op.example.com';
const REDIRECT_URI = 'https://rp.example.com/callback';
const CLIENT_ID = 'implicit-consent-client';
/** 2026-01-01T00:00:00Z in Unix seconds. */
const NOW = 1767225600;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW * 1000);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/**
 * Store a transaction of the response type (with the response mode the
 * authorization request asked for, if any), sign the End-User in for it and
 * approve it.
 */
async function approve(input: {
  transactionId: string;
  subject: string;
  responseType: AuthorizationResponseType;
  responseMode?: string;
}) {
  await registerClient(createDatabase(), {
    clientId: CLIENT_ID,
    redirectUris: [REDIRECT_URI],
    responseTypes: ['id_token token', 'id_token'],
  });
  const created = createAuthTransaction(
    {
      responseType: input.responseType,
      clientId: CLIENT_ID,
      redirectUri: REDIRECT_URI,
      redirectUriExplicit: true,
      scope: ['openid', 'profile'],
      state: 'state-1',
      nonce: 'nonce-1',
    },
    'csrf-1',
  );
  const transaction: AuthTransaction =
    input.responseMode === undefined ? created : ({ ...created, responseMode: input.responseMode } as AuthTransaction);
  const session = { subject: input.subject, authTime: NOW - 30, sessionId: 'session-1' };
  await stores.transactionStore.put('auth_txn:' + input.transactionId, transaction, 600);
  await stores.authSessionStore.set(input.transactionId, session);
  const outcome = await issueImplicitConsentResponse(await providerDependencies(), {
    transactionId: input.transactionId,
    transaction,
    session,
    issuer: ISSUER,
  });
  return { outcome };
}

/** The redirect target and the parameters in the fragment of the authorization response the outcome answers with. */
function fragmentOf(outcome: ConsentOutcome | undefined): { target: string; params: Record<string, string> } {
  const location = new URL((outcome as { response: { location: string } }).response.location);
  return {
    target: location.origin + location.pathname,
    params: Object.fromEntries(new URLSearchParams(location.hash.slice(1))),
  };
}

describe('issueImplicitConsentResponse', () => {
  // OIDC Core 1.0 §3.2.2.5 / RFC 9207 §2: the tokens, the state and iss in
  // the fragment; the transaction cookie is cleared.
  it('should redirect with the tokens, the state and iss in the fragment and clear the transaction cookie', async () => {
    const { outcome } = await approve({ transactionId: 'consent-txn-1', subject: 'consent-user-1', responseType: 'id_token token' });

    expect(outcome).toMatchObject({
      kind: 'authorization_response',
      response: { method: 'redirect', location: expect.any(String) },
      cookies: [buildClearedTransactionCookie()],
    });
    const { target, params } = fragmentOf(outcome);
    expect(target).toBe(REDIRECT_URI);
    expect(params).toEqual({
      access_token: expect.any(String),
      token_type: 'Bearer',
      expires_in: '3600',
      scope: 'openid profile',
      id_token: expect.any(String),
      state: 'state-1',
      iss: ISSUER,
    });
    expect(decodeJwt(params['id_token'] ?? '').payload).toMatchObject({ sub: 'consent-user-1', nonce: 'nonce-1' });
  });

  // OIDC Core 1.0 §3.1.2.1: a later prompt=none finds the consent; the
  // transaction and the login hand-off are over.
  it('should record the consent, finish the transaction and discard the login hand-off', async () => {
    await approve({ transactionId: 'consent-txn-2', subject: 'consent-user-2', responseType: 'id_token' });

    expect(await resolvers.consentResolver.hasConsent('consent-user-2', CLIENT_ID, ['openid', 'profile'])).toBe(true);
    expect(await stores.transactionStore.get('auth_txn:consent-txn-2')).toBeNull();
    expect(await stores.authSessionStore.get('consent-txn-2')).toBeUndefined();
  });

  // OAuth 2.0 Form Post Response Mode §2: the response mode the request asked for.
  it('should post the tokens and the state when the request asked for response_mode=form_post', async () => {
    const { outcome } = await approve({
      transactionId: 'consent-txn-3',
      subject: 'consent-user-3',
      responseType: 'id_token',
      responseMode: 'form_post',
    });

    expect(outcome).toEqual({
      kind: 'authorization_response',
      response: {
        method: 'form_post',
        action: REDIRECT_URI,
        fields: { id_token: expect.any(String), state: 'state-1', iss: ISSUER },
      },
      cookies: [buildClearedTransactionCookie()],
    });
  });

  // OIDC Core 1.0 §3.2.2.6: the error goes back to the client in the fragment.
  it('should answer server_error in the fragment, recording no consent, when no ID Token signing key has the registered alg', async () => {
    const deps = await providerDependencies();
    vi.spyOn(deps.clientResolver, 'findClient').mockResolvedValue({
      clientId: CLIENT_ID,
      redirectUris: [REDIRECT_URI],
      idTokenSignedResponseAlg: 'ES256',
    } as RegisteredClient);

    const { outcome } = await approve({ transactionId: 'consent-txn-4', subject: 'consent-user-4', responseType: 'id_token' });

    expect(outcome).toMatchObject({ kind: 'authorization_response', cookies: [buildClearedTransactionCookie()] });
    expect(fragmentOf(outcome).params).toEqual({
      error: 'server_error',
      error_description: 'No ID Token signing key registered for alg ES256',
      state: 'state-1',
      iss: ISSUER,
    });
    expect(await resolvers.consentResolver.hasConsent('consent-user-4', CLIENT_ID, ['openid'])).toBe(false);
  });

  // The steps after this one issue the code.
  it('should return undefined and keep the transaction of response_type=code', async () => {
    const { outcome } = await approve({ transactionId: 'consent-txn-5', subject: 'consent-user-5', responseType: 'code' });

    expect(outcome).toBeUndefined();
    expect(await stores.transactionStore.get('auth_txn:consent-txn-5')).toMatchObject({ responseType: 'code' });
  });
});
