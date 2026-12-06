import { createAuthTransaction, type AuthorizationResponseType, type AuthTransaction } from '@maronn-openid-connect/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { providerDependencies } from '../../../../../test-support/dependencies';
import { decodeJwt } from '../../../../../test-support/jwt';
import type { RegisteredClient } from '../../../config';
import { buildClearedTransactionCookie } from '../../../cookies';
import { createDatabase, registerClient } from '../../../db';
import type { ConsentOutcome } from '../../../endpoints/consent/screen';
import { resolvers, stores } from '../../../provider';
import { issueHybridConsentResponse } from './issue-hybrid-response';

// provider.ts keeps its clients and stores in the key-value store of db/ (in
// memory for the tests, vitest.config.ts) for the whole file, so every test
// uses a transaction and an End-User of its own.

const ISSUER = 'https://op.example.com';
const REDIRECT_URI = 'https://rp.example.com/callback';
const CLIENT_ID = 'hybrid-consent-client';
/** RFC 7636 Appendix B: the S256 code_challenge of its example code_verifier. */
const CODE_CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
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
 * authorization request asked for and the key it bound, if any), sign the
 * End-User in for it and approve it.
 */
async function approve(input: {
  transactionId: string;
  subject: string;
  responseType: AuthorizationResponseType;
  responseMode?: string;
  cnf?: Record<string, string>;
}) {
  await registerClient(createDatabase(), {
    clientId: CLIENT_ID,
    redirectUris: [REDIRECT_URI],
    responseTypes: ['code id_token token', 'code id_token', 'code token'],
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
      codeChallenge: CODE_CHALLENGE,
      codeChallengeMethod: 'S256',
    },
    'csrf-1',
  );
  const transaction = {
    ...created,
    ...(input.responseMode === undefined ? {} : { responseMode: input.responseMode }),
    ...(input.cnf === undefined ? {} : { cnf: input.cnf }),
  } as AuthTransaction;
  const session = { subject: input.subject, authTime: NOW - 30, sessionId: 'session-1' };
  await stores.transactionStore.put('auth_txn:' + input.transactionId, transaction, 600);
  await stores.authSessionStore.set(input.transactionId, session);
  const outcome = await issueHybridConsentResponse(await providerDependencies(), {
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

describe('issueHybridConsentResponse', () => {
  // OIDC Core 1.0 §3.3.2.5 / RFC 9207 §2: the code, the tokens, the state and
  // iss in the fragment; the transaction cookie is cleared.
  it('should redirect with the code, the tokens, the state and iss in the fragment and clear the transaction cookie', async () => {
    const { outcome } = await approve({ transactionId: 'hybrid-consent-txn-1', subject: 'hybrid-consent-user-1', responseType: 'code id_token token' });

    expect(outcome).toMatchObject({
      kind: 'authorization_response',
      response: { method: 'redirect', location: expect.any(String) },
      cookies: [buildClearedTransactionCookie()],
    });
    const { target, params } = fragmentOf(outcome);
    expect(target).toBe(REDIRECT_URI);
    expect(params).toEqual({
      code: expect.any(String),
      access_token: expect.any(String),
      token_type: 'Bearer',
      expires_in: '3600',
      scope: 'openid profile',
      id_token: expect.any(String),
      state: 'state-1',
      iss: ISSUER,
    });
    expect(decodeJwt(params['id_token'] ?? '').payload).toMatchObject({
      sub: 'hybrid-consent-user-1',
      nonce: 'nonce-1',
      c_hash: expect.any(String),
    });
  });

  // OIDC Core 1.0 §3.1.2.1: a later prompt=none finds the consent; the
  // transaction and the login hand-off are over, and the code is stored for
  // the token endpoint.
  it('should record the consent, store the code, finish the transaction and discard the login hand-off', async () => {
    const { outcome } = await approve({ transactionId: 'hybrid-consent-txn-2', subject: 'hybrid-consent-user-2', responseType: 'code id_token' });

    const { params } = fragmentOf(outcome);
    expect(Object.keys(params)).toEqual(['code', 'id_token', 'state', 'iss']);
    expect(await stores.authCodeStore.get(params['code'] ?? '')).toMatchObject({
      subject: 'hybrid-consent-user-2',
      scope: ['openid', 'profile'],
      sessionId: 'session-1',
    });
    expect(await resolvers.consentResolver.hasConsent('hybrid-consent-user-2', CLIENT_ID, ['openid', 'profile'])).toBe(true);
    expect(await stores.transactionStore.get('auth_txn:hybrid-consent-txn-2')).toBeNull();
    expect(await stores.authSessionStore.get('hybrid-consent-txn-2')).toBeUndefined();
  });

  // RFC 9449 §10: the code of a request bound to a key with dpop_jkt (the dpop
  // extension) carries the key of the transaction to the token endpoint.
  it('should carry the confirmation of the transaction into the stored code', async () => {
    const cnf = { jkt: 'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs' };

    const { outcome } = await approve({ transactionId: 'hybrid-consent-txn-cnf', subject: 'hybrid-consent-user-cnf', responseType: 'code id_token', cnf });
    const { outcome: unbound } = await approve({ transactionId: 'hybrid-consent-txn-no-cnf', subject: 'hybrid-consent-user-no-cnf', responseType: 'code id_token' });

    expect(await stores.authCodeStore.get(fragmentOf(outcome).params['code'] ?? '')).toMatchObject({ cnf });
    expect(await stores.authCodeStore.get(fragmentOf(unbound).params['code'] ?? '')).not.toHaveProperty('cnf');
  });

  // OAuth 2.0 Form Post Response Mode §2: the response mode the request asked for.
  it('should post the code, the tokens and the state when the request asked for response_mode=form_post', async () => {
    const { outcome } = await approve({
      transactionId: 'hybrid-consent-txn-3',
      subject: 'hybrid-consent-user-3',
      responseType: 'code token',
      responseMode: 'form_post',
    });

    expect(outcome).toEqual({
      kind: 'authorization_response',
      response: {
        method: 'form_post',
        action: REDIRECT_URI,
        fields: {
          code: expect.any(String),
          access_token: expect.any(String),
          token_type: 'Bearer',
          expires_in: '3600',
          scope: 'openid profile',
          state: 'state-1',
          iss: ISSUER,
        },
      },
      cookies: [buildClearedTransactionCookie()],
    });
  });

  // OIDC Core 1.0 §3.3.2.6: the error goes back to the client in the fragment,
  // before anything is stored.
  it('should answer server_error in the fragment, recording no consent, when no ID Token signing key has the registered alg', async () => {
    const deps = await providerDependencies();
    vi.spyOn(deps.clientResolver, 'findClient').mockResolvedValue({
      clientId: CLIENT_ID,
      redirectUris: [REDIRECT_URI],
      idTokenSignedResponseAlg: 'ES256',
    } as RegisteredClient);

    const { outcome } = await approve({ transactionId: 'hybrid-consent-txn-4', subject: 'hybrid-consent-user-4', responseType: 'code id_token' });

    expect(outcome).toMatchObject({ kind: 'authorization_response', cookies: [buildClearedTransactionCookie()] });
    expect(fragmentOf(outcome).params).toEqual({
      error: 'server_error',
      error_description: 'No ID Token signing key registered for alg ES256',
      state: 'state-1',
      iss: ISSUER,
    });
    expect(await resolvers.consentResolver.hasConsent('hybrid-consent-user-4', CLIENT_ID, ['openid'])).toBe(false);
  });

  // The steps after this one issue the code of the code flow; the Implicit
  // Flow has a step of its own.
  it('should return undefined and keep the transaction of response_type=code and of id_token', async () => {
    const code = await approve({ transactionId: 'hybrid-consent-txn-5', subject: 'hybrid-consent-user-5', responseType: 'code' });
    const implicit = await approve({ transactionId: 'hybrid-consent-txn-6', subject: 'hybrid-consent-user-6', responseType: 'id_token' });

    expect(code.outcome).toBeUndefined();
    expect(await stores.transactionStore.get('auth_txn:hybrid-consent-txn-5')).toMatchObject({ responseType: 'code' });
    expect(implicit.outcome).toBeUndefined();
    expect(await stores.transactionStore.get('auth_txn:hybrid-consent-txn-6')).toMatchObject({ responseType: 'id_token' });
  });
});
