import { afterEach, describe, expect, it } from 'vitest';
import { signIdToken, signInBrowser } from '../../../../../../test-support/browser-flows.js';
import { providerDependencies } from '../../../../../../test-support/context.js';
import { buildClearedSessionCookie } from '../../../../../cookies.js';
import { rpInitiatedLogoutConfig } from '../../../config.js';
import { parseLogoutConfirmation } from '../../../cookies.js';
import type { EndSessionParameter, LogoutOutcome } from '../outcome.js';
import { processEndSessionRequest } from './process-end-session-request.js';

/**
 * The dependencies of the provider, and the Cookie header of a browser with
 * alice's OP session (null, a request without the header, when signedIn is
 * false; the session is in the store either way).
 */
async function logoutRequest(input: { signedIn?: boolean } = {}) {
  const { deps, stores } = await providerDependencies();
  const session = await signInBrowser(stores, 'alice');
  return { deps, stores, sessionId: session.sessionId, cookie: input.signedIn === false ? null : session.cookie };
}

/** The parameters of a logout request that sends each name once. */
function parametersOf(values: Record<string, string>): EndSessionParameter[] {
  return Object.entries(values).map(([name, value]) => ({ name, value }));
}

/** The confirmation the cookie of a confirmation outcome carries. */
function confirmationOf(outcome: LogoutOutcome) {
  const [cookie = ''] = (outcome as Extract<LogoutOutcome, { kind: 'confirmation' }>).cookies;
  return parseLogoutConfirmation(cookie.split(';')[0] ?? null);
}

describe('processEndSessionRequest', () => {
  afterEach(() => {
    delete rpInitiatedLogoutConfig.postLogoutRedirectUris['rp-client'];
    delete rpInitiatedLogoutConfig.postLogoutRedirectUris['other-client'];
  });

  // RP-Initiated Logout 1.0 §2: a hint for the current session's End-User logs out at once.
  describe('Immediate logout', () => {
    it('should delete the session and clear its cookie for a valid hint of the session user', async () => {
      const { deps, stores, sessionId, cookie } = await logoutRequest();
      const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client' });

      expect(
        await processEndSessionRequest(deps, { cookie, parameters: parametersOf({ id_token_hint: idTokenHint }) }),
      ).toEqual({
        kind: 'completed',
        cookies: [buildClearedSessionCookie()],
      });
      expect(await stores.browserSessionStore.get(sessionId)).toBeUndefined();
    });

    // RP-Initiated Logout 1.0 §3: only an exactly registered URI, with state appended.
    it('should redirect to the registered post_logout_redirect_uri with state appended', async () => {
      rpInitiatedLogoutConfig.postLogoutRedirectUris['rp-client'] = ['https://rp.example.com/bye'];
      const { deps, cookie } = await logoutRequest();
      const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client' });

      expect(
        await processEndSessionRequest(deps, {
          cookie,
          parameters: parametersOf({
            id_token_hint: idTokenHint,
            post_logout_redirect_uri: 'https://rp.example.com/bye',
            state: 'xyz 1',
          }),
        }),
      ).toEqual({
        kind: 'redirect',
        location: 'https://rp.example.com/bye?state=xyz+1',
        cookies: [buildClearedSessionCookie()],
      });
    });

    it('should show the completed screen instead of redirecting to an unregistered URI', async () => {
      rpInitiatedLogoutConfig.postLogoutRedirectUris['rp-client'] = ['https://rp.example.com/bye'];
      const { deps, cookie } = await logoutRequest();
      const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client' });

      expect(
        await processEndSessionRequest(deps, {
          cookie,
          parameters: parametersOf({
            id_token_hint: idTokenHint,
            post_logout_redirect_uri: 'https://rp.example.com/bye/other',
          }),
        }),
      ).toEqual({ kind: 'completed', cookies: [buildClearedSessionCookie()] });
    });
  });

  // RP-Initiated Logout 1.0 §2 MUST: ask the End-User first; nothing is deleted yet.
  describe('Confirmation', () => {
    it('should ask for confirmation and keep the session without an id_token_hint', async () => {
      const { deps, stores, sessionId, cookie } = await logoutRequest();

      const outcome = await processEndSessionRequest(deps, { cookie, parameters: [] });

      expect(outcome).toMatchObject({ kind: 'confirmation' });
      expect(confirmationOf(outcome)).toEqual({
        csrfSecret: (outcome as Extract<LogoutOutcome, { kind: 'confirmation' }>).csrfToken,
        redirectTo: null,
      });
      expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: 'alice' });
    });

    it("should ask for confirmation for a valid hint of another user and keep the hint's redirect", async () => {
      rpInitiatedLogoutConfig.postLogoutRedirectUris['rp-client'] = ['https://rp.example.com/bye'];
      const { deps, stores, sessionId, cookie } = await logoutRequest();
      const idTokenHint = await signIdToken({ subject: 'bob', clientId: 'rp-client' });

      const outcome = await processEndSessionRequest(deps, {
        cookie,
        parameters: parametersOf({
          id_token_hint: idTokenHint,
          post_logout_redirect_uri: 'https://rp.example.com/bye',
        }),
      });

      expect(outcome).toMatchObject({ kind: 'confirmation' });
      expect(confirmationOf(outcome)?.redirectTo).toBe('https://rp.example.com/bye');
      expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: 'alice' });
    });

    it('should ask for confirmation without a redirect for a hint signed by another issuer', async () => {
      rpInitiatedLogoutConfig.postLogoutRedirectUris['rp-client'] = ['https://rp.example.com/bye'];
      const { deps, cookie } = await logoutRequest();
      const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client', issuer: 'https://evil.example.com' });

      const outcome = await processEndSessionRequest(deps, {
        cookie,
        parameters: parametersOf({
          id_token_hint: idTokenHint,
          post_logout_redirect_uri: 'https://rp.example.com/bye',
        }),
      });

      expect(outcome).toMatchObject({ kind: 'confirmation' });
      expect(confirmationOf(outcome)?.redirectTo).toBeNull();
    });

    // RP-Initiated Logout 1.0 §2: client_id must match the client the hint was issued to.
    it('should ask for confirmation without a redirect when client_id is not the audience of the hint', async () => {
      rpInitiatedLogoutConfig.postLogoutRedirectUris['other-client'] = ['https://rp.example.com/bye'];
      const { deps, cookie } = await logoutRequest();
      const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client' });

      const outcome = await processEndSessionRequest(deps, {
        cookie,
        parameters: parametersOf({
          id_token_hint: idTokenHint,
          client_id: 'other-client',
          post_logout_redirect_uri: 'https://rp.example.com/bye',
        }),
      });

      expect(outcome).toMatchObject({ kind: 'confirmation' });
      expect(confirmationOf(outcome)?.redirectTo).toBeNull();
    });

    // A request without a Cookie header names no session, so even a valid hint of alice proves no logout of this browser.
    it('should ask for confirmation and keep the session for a valid hint when the request has no Cookie header', async () => {
      const { deps, stores, sessionId, cookie } = await logoutRequest({ signedIn: false });
      const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client' });

      const outcome = await processEndSessionRequest(deps, { cookie, parameters: parametersOf({ id_token_hint: idTokenHint }) });

      expect(outcome).toMatchObject({ kind: 'confirmation' });
      expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: 'alice' });
    });
  });

  // The step, not the mapper, chooses among the values of a repeated parameter: the first one (parseEndSessionRequest()).
  describe('Repeated parameters', () => {
    it('should use the first value of a repeated id_token_hint and log out at once when it is the valid one', async () => {
      const { deps, stores, sessionId, cookie } = await logoutRequest();
      const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client' });

      expect(
        await processEndSessionRequest(deps, {
          cookie,
          parameters: [
            { name: 'id_token_hint', value: idTokenHint },
            { name: 'id_token_hint', value: 'not-a-jwt' },
          ],
        }),
      ).toEqual({ kind: 'completed', cookies: [buildClearedSessionCookie()] });
      expect(await stores.browserSessionStore.get(sessionId)).toBeUndefined();
    });

    it('should use the first value of a repeated id_token_hint and ask for confirmation when it is the invalid one', async () => {
      const { deps, stores, sessionId, cookie } = await logoutRequest();
      const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client' });

      const outcome = await processEndSessionRequest(deps, {
        cookie,
        parameters: [
          { name: 'id_token_hint', value: 'not-a-jwt' },
          { name: 'id_token_hint', value: idTokenHint },
        ],
      });

      expect(outcome).toMatchObject({ kind: 'confirmation' });
      expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: 'alice' });
    });
  });

  // An outage of the key set must not degrade silently into "invalid hint".
  it('should rethrow a failure of the JWKS provider', async () => {
    const outage = new Error('JWKS unavailable');
    const { deps, cookie } = await logoutRequest();
    const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client' });

    await expect(
      processEndSessionRequest(
        { ...deps, jwksProvider: () => Promise.reject(outage) },
        { cookie, parameters: parametersOf({ id_token_hint: idTokenHint }) },
      ),
    ).rejects.toBe(outage);
  });
});
