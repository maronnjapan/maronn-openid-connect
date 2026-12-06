import { createAuthTransaction, type AuthorizationResponseType, type SigningKeyProvider } from '@maronn-openid-connect/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { requestTo } from '../../../test-support/context';
import { buildClearedTransactionCookie } from '../../_oidc-provider/cookies';
import { createDatabase, registerClient } from '../../_oidc-provider/db';
import { config, resolvers, stores } from '../../_oidc-provider/provider';
import { POST } from './route';

// provider.ts keeps its stores in the key-value store of db/ (in memory for
// the tests, vitest.config.ts) for the whole file, so every test decides on a
// transaction of its own.

const CLIENT_ID = 'consent-decision-client';
const REDIRECT_URI = 'https://rp.example.com/callback';
const SUBJECT = 'consent-decision-user';
/** RFC 7636 Appendix B: the S256 code_challenge of its example code_verifier. */
const CODE_CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

beforeAll(async () => {
  await registerClient(createDatabase(), {
    clientId: CLIENT_ID,
    redirectUris: [REDIRECT_URI],
    responseTypes: ['code', 'id_token'],
  });
});

afterEach(() => vi.restoreAllMocks());

/** Make the signing key provider that provider.ts keeps on globalThis fail to load the keys. */
function failToLoadSigningKeys(): void {
  const registry = globalThis as typeof globalThis & { __oidcSigningKeyProvider: SigningKeyProvider };
  vi.spyOn(registry.__oidcSigningKeyProvider, 'getSigningKeys').mockRejectedValue(new Error('the key store is down'));
}

/**
 * Store a live transaction of the client under transactionId, with csrf_token
 * csrf-1 and the members given (as a feature adds them to it), and sign the
 * End-User in for it unless signedIn is false.
 */
async function storeTransaction(
  transactionId: string,
  added: Record<string, unknown> = {},
  options: { responseType?: AuthorizationResponseType; signedIn?: boolean } = {},
): Promise<void> {
  const transaction = {
    ...createAuthTransaction(
      {
        responseType: options.responseType ?? 'code',
        clientId: CLIENT_ID,
        redirectUri: REDIRECT_URI,
        redirectUriExplicit: true,
        scope: ['openid'],
        state: 'state-1',
        nonce: 'nonce-1',
        codeChallenge: CODE_CHALLENGE,
        codeChallengeMethod: 'S256',
      },
      'csrf-1',
    ),
    ...added,
  };
  await stores.transactionStore.put('auth_txn:' + transactionId, transaction, 600);
  if (options.signedIn === false) return;
  await stores.authSessionStore.set(transactionId, { subject: SUBJECT, authTime: Math.floor(Date.now() / 1000) - 30 });
}

/**
 * The decision of the consent form of transactionId, posted from the OP's own
 * page with the transaction cookie; fields and headers replace the ones of the
 * form and of the request.
 */
function decision(transactionId: string, fields: Record<string, string> = {}, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(requestTo(`/consent/decision?transaction_id=${transactionId}`, {
    method: 'POST',
    headers: { Cookie: `__Host-oidc_txn=${transactionId}`, 'Sec-Fetch-Site': 'same-origin', ...headers },
    body: new URLSearchParams({ transaction_id: transactionId, csrf_token: 'csrf-1', action: 'approve', ...fields }),
  }));
}

/** Where a response redirects to, and the parameters of its query and of its fragment. */
function redirectOf(response: Response): { target: string; query: Record<string, string>; fragment: Record<string, string> } {
  const location = new URL(response.headers.get('Location') ?? '');
  return {
    target: location.origin + location.pathname,
    query: Object.fromEntries(location.searchParams),
    fragment: Object.fromEntries(new URLSearchParams(location.hash.slice(1))),
  };
}

/** The error and error_description of the OP's error page a response redirects to. */
function errorPageOf(response: Response): { error: string | null; error_description: string | null } {
  const location = new URL(response.headers.get('Location') ?? '');
  return { error: location.searchParams.get('error'), error_description: location.searchParams.get('error_description') };
}

/**
 * Store a code flow transaction (with the members a feature added to it), sign
 * the End-User in for it, approve it from the consent screen and return where
 * the answer redirects to and the stored code it carries.
 */
async function approve(transactionId: string, added: Record<string, unknown> = {}) {
  await storeTransaction(transactionId, added);
  const response = await POST(decision(transactionId));
  const location = new URL(response.headers.get('Location') ?? '');
  const code = location.searchParams.get('code') ?? '';
  return { target: location.origin + location.pathname, stored: await stores.authCodeStore.get(code) };
}

describe('POST', () => {
  describe('Refusals', () => {
    it.each(['approve', 'deny'])('should reject a mismatched transaction before processing %s or changing its stores', async (action) => {
      const read = vi.spyOn(stores.transactionStore, 'get');
      const remove = vi.spyOn(stores.transactionStore, 'delete');
      const removeSession = vi.spyOn(stores.authSessionStore, 'delete');
      const issue = vi.spyOn(stores.authCodeStore, 'set');
      const request = new NextRequest(requestTo('/consent/decision?transaction_id=txn-1', {
        method: 'POST',
        headers: { Cookie: '__Host-oidc_txn=txn-1', 'Sec-Fetch-Site': 'same-origin' },
        body: new URLSearchParams({ transaction_id: 'txn-2', csrf_token: 'csrf-1', action }),
      }));

      const response = await POST(request);

      expect(response.status).toBe(303);
      expect(new URL(response.headers.get('Location')!).searchParams.get('error')).toBe('invalid_transaction_binding');
      expect(read).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
      expect(removeSession).not.toHaveBeenCalled();
      expect(issue).not.toHaveBeenCalled();
      expect(response.headers.getSetCookie()).toEqual([]);
    });

    // The origin is checked from the headers the browser sets, before the form is read.
    it('should send a decision posted from another origin to the error page before it reads the form', async () => {
      const request = decision('txn-decision-1', {}, { 'Sec-Fetch-Site': 'cross-site' });
      const formData = vi.spyOn(request, 'formData');

      const response = await POST(request);

      expect(response.status).toBe(303);
      expect(errorPageOf(response)).toEqual({
        error: 'cross_origin_request',
        error_description: 'This form can only be submitted from the authorization server itself.',
      });
      expect(formData).not.toHaveBeenCalled();
    });

    it('should tell a browser that is in no authorization request so on the error page', async () => {
      const response = await POST(decision('txn-decision-2', {}, { Cookie: 'theme=dark' }));

      expect(response.status).toBe(303);
      expect(errorPageOf(response)).toEqual({
        error: 'invalid_transaction_binding',
        error_description: 'No authorization request is in progress in this browser. Start again from the application.',
      });
    });

    it('should send a decision on a transaction that is not stored to the error page', async () => {
      const response = await POST(decision('txn-decision-gone'));

      expect(response.status).toBe(303);
      expect(errorPageOf(response)).toEqual({
        error: 'transaction_not_found',
        error_description: 'Auth transaction not found. The session may have expired.',
      });
    });

    // The transaction store of db/ forgets a transaction once its expiresAt has passed, so it is not found.
    it('should send a decision on a transaction whose expiresAt has passed to the error page', async () => {
      await storeTransaction('txn-decision-3', { expiresAt: Date.now() - 1000 });

      const response = await POST(decision('txn-decision-3'));

      expect(response.status).toBe(303);
      expect(errorPageOf(response)).toEqual({
        error: 'transaction_not_found',
        error_description: 'Auth transaction not found. The session may have expired.',
      });
    });

    it('should reject a csrf_token of another form before it issues a code or changes the transaction', async () => {
      await storeTransaction('txn-decision-4');
      const issue = vi.spyOn(stores.authCodeStore, 'set');

      const response = await POST(decision('txn-decision-4', { csrf_token: 'another-csrf' }));

      expect(response.status).toBe(303);
      expect(errorPageOf(response).error).toBe('invalid_csrf_token');
      expect(issue).not.toHaveBeenCalled();
      expect(await stores.transactionStore.get('auth_txn:txn-decision-4')).toMatchObject({ clientId: CLIENT_ID });
      expect(response.headers.getSetCookie()).toEqual([]);
    });

    // OIDC Core 1.0 §3.1.2.4 / §3.1.2.6: no decision is not a denial, so the browser stays on the OP.
    it('should send an unknown decision to the error page and keep the transaction', async () => {
      await storeTransaction('txn-decision-5');

      const response = await POST(decision('txn-decision-5', { action: 'maybe' }));

      expect(response.status).toBe(303);
      expect(errorPageOf(response)).toEqual({
        error: 'invalid_request',
        error_description: 'Invalid consent decision. Please use the Approve or Deny button.',
      });
      expect(await stores.transactionStore.get('auth_txn:txn-decision-5')).toMatchObject({ clientId: CLIENT_ID });
    });

    it('should send an approval without a signed-in End-User back to the login screen of the transaction', async () => {
      await storeTransaction('txn-decision-6', {}, { signedIn: false });

      const response = await POST(decision('txn-decision-6'));

      const location = new URL(response.headers.get('Location') ?? '');
      expect(response.status).toBe(303);
      expect(location.origin).toBe(new URL(config.issuer).origin);
      expect(location.pathname + location.search).toBe('/login?transaction_id=txn-decision-6');
      expect(await stores.transactionStore.get('auth_txn:txn-decision-6')).toMatchObject({ clientId: CLIENT_ID });
    });

    // Like the other endpoints of every framework, the endpoint stops when the signing keys cannot be loaded.
    it('should answer 503 server_error before it reads the form when the signing keys cannot be loaded', async () => {
      failToLoadSigningKeys();
      const request = decision('txn-decision-7');
      const formData = vi.spyOn(request, 'formData');

      const response = await POST(request);

      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
      expect(formData).not.toHaveBeenCalled();
    });
  });

  describe('Decision', () => {
    // OIDC Core 1.0 §3.1.2.5 / RFC 9207 §2: the code, the state and iss in the
    // query; the transaction is over, so its cookie is cleared.
    it('should redirect to the client with the code, the state and iss and record the consent when the End-User approves', async () => {
      await storeTransaction('txn-decision-8');

      const response = await POST(decision('txn-decision-8'));

      expect(response.status).toBe(302);
      const { target, query } = redirectOf(response);
      expect(target).toBe(REDIRECT_URI);
      expect(query).toEqual({ code: expect.any(String), state: 'state-1', iss: config.issuer });
      expect(await stores.authCodeStore.get(query['code'] ?? '')).toMatchObject({ clientId: CLIENT_ID, subject: SUBJECT });
      expect(await resolvers.consentResolver.hasConsent(SUBJECT, CLIENT_ID, ['openid'])).toBe(true);
      expect(await stores.transactionStore.get('auth_txn:txn-decision-8')).toBeNull();
      expect(await stores.authSessionStore.get('txn-decision-8')).toBeUndefined();
      expect(response.headers.getSetCookie()).toEqual([buildClearedTransactionCookie()]);
    });

    // OIDC Core 1.0 §3.1.2.6: the denial goes back to the client as access_denied.
    it('should redirect to the client with access_denied and end the transaction when the End-User denies', async () => {
      await storeTransaction('txn-decision-9');

      const response = await POST(decision('txn-decision-9', { action: 'deny' }));

      expect(response.status).toBe(302);
      expect(redirectOf(response)).toMatchObject({
        target: REDIRECT_URI,
        query: { error: 'access_denied', state: 'state-1', iss: config.issuer },
      });
      expect(await stores.transactionStore.get('auth_txn:txn-decision-9')).toBeNull();
      expect(await stores.authSessionStore.get('txn-decision-9')).toBeUndefined();
      expect(response.headers.getSetCookie()).toEqual([buildClearedTransactionCookie()]);
    });

    // OAuth 2.0 Form Post Response Mode §2: the parameters are posted by a form the OP answers with.
    it('should answer with the form that posts the code, the state and iss when the request asked for form_post', async () => {
      await storeTransaction('txn-decision-10', { responseMode: 'form_post' });

      const response = await POST(decision('txn-decision-10'));

      const html = await response.text();
      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Type')).toBe('text/html; charset=UTF-8');
      expect(html).toContain(`<form method="post" action="${REDIRECT_URI}">`);
      expect(html).toMatch(/<input type="hidden" name="code" value="[A-Za-z0-9_-]+"\/>/);
      expect(html).toContain('<input type="hidden" name="state" value="state-1"/>');
      expect(html).toContain(`<input type="hidden" name="iss" value="${config.issuer}"/>`);
      expect(response.headers.getSetCookie()).toEqual([buildClearedTransactionCookie()]);
    });

    // OIDC Core 1.0 §3.2.2.5: the implicit-flow feature answers its response type with the ID Token in the fragment.
    it('should redirect with the ID Token in the fragment when the End-User approves a request of the Implicit Flow', async () => {
      await storeTransaction('txn-decision-11', { responseMode: 'fragment' }, { responseType: 'id_token' });

      const response = await POST(decision('txn-decision-11'));

      expect(response.status).toBe(302);
      const { target, query, fragment } = redirectOf(response);
      expect(target).toBe(REDIRECT_URI);
      expect(query).toEqual({});
      expect(fragment).toEqual({ id_token: expect.any(String), state: 'state-1', iss: config.issuer });
      expect(response.headers.getSetCookie()).toEqual([buildClearedTransactionCookie()]);
    });
  });

  // RFC 9449 §10: the code of a request bound to a key with dpop_jkt (the dpop
  // extension) carries the key of the transaction to the token endpoint.
  describe('Key binding of the request', () => {
    it('should carry the confirmation of the transaction into the code it issues', async () => {
      const cnf = { jkt: 'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs' };

      const approved = await approve('consent-decision-txn-cnf', { cnf });

      expect(approved).toMatchObject({ target: REDIRECT_URI, stored: { clientId: CLIENT_ID, subject: SUBJECT, cnf } });
    });

    it('should store the code of a transaction that is not bound without cnf', async () => {
      const approved = await approve('consent-decision-txn-no-cnf');

      expect(approved).toMatchObject({ target: REDIRECT_URI, stored: { clientId: CLIENT_ID, subject: SUBJECT } });
      expect(approved.stored).not.toHaveProperty('cnf');
    });
  });
});
