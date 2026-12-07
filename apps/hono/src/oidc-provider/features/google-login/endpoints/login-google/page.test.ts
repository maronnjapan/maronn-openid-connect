import type { GoogleIdTokenPayload, GoogleIdTokenVerifier } from '@maronn-openid-connect/google-login';
import { describe, expect, it, vi } from 'vitest';
import { mountPage } from '../../../../../test-support/browser-flows.js';
import { formPost, requestTo, TEST_ISSUER } from '../../../../../test-support/context.js';
import { storeTransaction } from '../../../../../test-support/extensions.js';
import { createEmptyDatabase } from '../../../../db/memory/database.js';
import { createProviderStores } from '../../../../db/memory/stores.js';
import { createGoogleLoginNonceStore } from '../../store.js';
import { loginGooglePage } from './page.js';

/** A verifier standing in for google-auth-library: it accepts every token as Google's account google-sub-1. */
function fakeVerifier() {
  return {
    verify: vi.fn<GoogleIdTokenVerifier['verify']>(async (): Promise<GoogleIdTokenPayload> => {
      const now = Math.floor(Date.now() / 1000);
      return { iss: 'https://accounts.google.com', aud: 'google-client-id', sub: 'google-sub-1', iat: now, exp: now + 3600, nonce: 'nonce-1' };
    }),
  };
}

/**
 * The Google callback, with Google login configured (unless configured is
 * false), on a database where nonce-1 is issued for txn-1 and txn-1 is
 * pending.
 */
async function callbackApp(input: { configured?: boolean } = {}) {
  const db = createEmptyDatabase();
  const stores = createProviderStores(db);
  await storeTransaction(stores, 'txn-1');
  await createGoogleLoginNonceStore(stores.upstreamLoginStore).put(
    'google_login_nonce:nonce-1',
    { transactionId: 'txn-1', expiresAt: Date.now() + 600_000 },
    600,
  );
  const verifier = fakeVerifier();
  const app = mountPage('/login/google', loginGooglePage, {
    db,
    options: {
      config: input.configured === false ? {} : { googleLogin: { clientId: 'google-client-id' } },
      googleIdTokenVerifier: verifier,
    },
  });
  return { app, db, verifier };
}

describe('loginGooglePage', () => {
  describe('POST /login/google', () => {
    it('should answer the error page with 404 without reading the form while Google login is not configured', async () => {
      const { app, verifier } = await callbackApp({ configured: false });
      const request = formPost('/login/google', { credential: 'google-id-token', g_csrf_token: 'csrf-1' }, { Cookie: 'g_csrf_token=csrf-1' });

      const response = await app.request(request);

      expect(response.status).toBe(404);
      expect(await response.text()).toContain('<p>not_found</p><p>Google login is not configured</p>');
      expect(request.bodyUsed).toBe(false);
      expect(verifier.verify).not.toHaveBeenCalled();
    });

    // OIDC Core 1.0 §3.1.2.3: the OP session is established exactly as for a password login.
    it('should redirect to the consent screen of the transaction with the OP session cookie', async () => {
      const { app, db } = await callbackApp();

      const response = await app.request(
        formPost('/login/google', { credential: 'google-id-token', g_csrf_token: 'csrf-1' }, { Cookie: 'g_csrf_token=csrf-1' }),
      );

      const [sessionId] = [...db.browserSessions.keys()];
      expect({
        status: response.status,
        location: response.headers.get('Location'),
        setCookies: response.headers.getSetCookie(),
      }).toEqual({
        status: 302,
        location: `${TEST_ISSUER}/consent?transaction_id=txn-1`,
        setCookies: [`session_id=${sessionId}; HttpOnly; Secure; SameSite=Lax; Path=/`],
      });
    });

    // Double Submit Cookie: the error is shown on the OP's own page, never redirected to the client.
    it('should answer the error page with the status of the callback check when the g_csrf_token cookie is missing', async () => {
      const { app, db } = await callbackApp();

      const response = await app.request(formPost('/login/google', { credential: 'google-id-token', g_csrf_token: 'csrf-1' }));

      expect(response.status).toBe(400);
      expect(await response.text()).toContain('<p>csrf_token_missing_in_cookie</p><p>No CSRF token in Cookie.</p>');
      expect(db.browserSessions.size).toBe(0);
    });

    it('should treat a credential sent as a file as missing, without verifying it', async () => {
      const { app, verifier } = await callbackApp();
      const form = new FormData();
      form.append('credential', new File(['google-id-token'], 'credential.txt'));
      form.append('g_csrf_token', 'csrf-1');

      const response = await app.request(
        requestTo('/login/google', { method: 'POST', headers: { Cookie: 'g_csrf_token=csrf-1' }, body: form }),
      );

      expect(response.status).toBe(400);
      expect(await response.text()).toContain('<p>missing_credential</p><p>No credential in post body.</p>');
      expect(verifier.verify).not.toHaveBeenCalled();
    });
  });
});
