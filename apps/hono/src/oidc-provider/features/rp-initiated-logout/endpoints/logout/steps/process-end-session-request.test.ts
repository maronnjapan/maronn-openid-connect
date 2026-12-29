import { afterEach, describe, expect, it, vi } from 'vitest';
import { signIdToken, signInBrowser } from '../../../../../../test-support/browser-flows.js';
import { providerDependencies } from '../../../../../../test-support/context.js';
import { buildClearedSessionCookie } from '../../../../../cookies.js';
import { registerClient } from '../../../../../db/memory/clients.js';
import type { Feature } from '../../../../feature.js';
import { parseLogoutConfirmation } from '../../../cookies.js';
import type { EndSessionParameter, LogoutOutcome } from '../outcome.js';
import { processEndSessionRequest } from './process-end-session-request.js';

// The features the ended session is handed to (session-end.ts): a test puts
// its own into this list, which stands for features/enabled.ts.
const enabled = vi.hoisted(() => ({ features: [] as Feature[] }));
vi.mock('../../../../enabled.js', () => ({ features: enabled.features }));

/**
 * The dependencies of the provider, and the Cookie header of a browser with
 * alice's OP session (null, a request without the header, when signedIn is
 * false; the session is in the store either way). The clients of
 * postLogoutRedirectUris are registered with those post-logout redirect URIs
 * (RP-Initiated Logout 1.0 §3.1).
 */
async function logoutRequest(input: { signedIn?: boolean; postLogoutRedirectUris?: Record<string, string[]> } = {}) {
  const { deps, stores, db } = await providerDependencies();
  for (const [clientId, postLogoutRedirectUris] of Object.entries(input.postLogoutRedirectUris ?? {})) {
    await registerClient(db, { clientId, redirectUris: ['https://rp.example.com/callback'], postLogoutRedirectUris });
  }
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
    enabled.features.splice(0);
    vi.restoreAllMocks();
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
        frontchannelLogoutUris: [],
      });
      expect(await stores.browserSessionStore.get(sessionId)).toBeUndefined();
    });

    // RP-Initiated Logout 1.0 §3: only an exactly registered URI, with state appended.
    it('should redirect to the registered post_logout_redirect_uri with state appended', async () => {
      const { deps, cookie } = await logoutRequest({ postLogoutRedirectUris: { 'rp-client': ['https://rp.example.com/bye'] } });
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
        frontchannelLogoutUris: [],
      });
    });

    // A client registered through POST /register keeps the URIs under the name of the wire (dynamic-client-registration).
    it('should redirect to a post_logout_redirect_uri of the registration metadata of a dynamically registered client', async () => {
      const { deps, cookie } = await logoutRequest();
      const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'dcr-client' });
      const resolved = {
        clientId: 'dcr-client',
        redirectUris: ['https://rp.example.com/callback'],
        registrationMetadata: { post_logout_redirect_uris: ['https://rp.example.com/bye'] },
      };
      const findClient = vi.fn(async (clientId: string) => (clientId === 'dcr-client' ? resolved : null));

      expect(
        await processEndSessionRequest(
          { ...deps, clientResolver: { ...deps.clientResolver, findClient } },
          {
            cookie,
            parameters: parametersOf({ id_token_hint: idTokenHint, post_logout_redirect_uri: 'https://rp.example.com/bye' }),
          },
        ),
      ).toEqual({
        kind: 'redirect',
        location: 'https://rp.example.com/bye',
        cookies: [buildClearedSessionCookie()],
        frontchannelLogoutUris: [],
      });
    });

    // OIDC Front-Channel Logout 1.0 §3: the features learn of the ended session; their cookies follow the
    // cleared session cookie and the logout page opens their URIs.
    it('should add the cookies and the front-channel logout URIs of the features to the outcome', async () => {
      enabled.features.push({
        id: 'frontchannel-test',
        session: { ended: async () => ({ cookies: ['fc=1'], frontchannelLogoutUris: ['https://rp.example.com/frontchannel'] }) },
      });
      const { deps, cookie } = await logoutRequest({ postLogoutRedirectUris: { 'rp-client': ['https://rp.example.com/bye'] } });
      const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client' });

      expect(
        await processEndSessionRequest(deps, {
          cookie,
          parameters: parametersOf({ id_token_hint: idTokenHint, post_logout_redirect_uri: 'https://rp.example.com/bye' }),
        }),
      ).toEqual({
        kind: 'redirect',
        location: 'https://rp.example.com/bye',
        cookies: [buildClearedSessionCookie(), 'fc=1'],
        frontchannelLogoutUris: ['https://rp.example.com/frontchannel'],
      });
    });

    // The session is already deleted when the hooks run: a failing hook does not undo the logout.
    it('should log the browser out when a feature fails at the ended session', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      enabled.features.push({ id: 'broken', session: { ended: () => Promise.reject(new Error('unreachable')) } });
      const { deps, stores, sessionId, cookie } = await logoutRequest();
      const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client' });

      expect(
        await processEndSessionRequest(deps, { cookie, parameters: parametersOf({ id_token_hint: idTokenHint }) }),
      ).toEqual({ kind: 'completed', cookies: [buildClearedSessionCookie()], frontchannelLogoutUris: [] });
      expect(await stores.browserSessionStore.get(sessionId)).toBeUndefined();
    });

    // RP-Initiated Logout 1.0 §3 MUST NOT redirect to it; §4 leaves the OP to ask the End-User whether to log out.
    it.each([
      ['an unregistered URI', 'https://rp.example.com/bye/other'],
      ['a registered URI with a query added', 'https://rp.example.com/bye?foo=bar'],
    ])('should ask for confirmation without a redirect and keep the session for %s', async (_name, postLogoutRedirectUri) => {
      const { deps, stores, sessionId, cookie } = await logoutRequest({
        postLogoutRedirectUris: { 'rp-client': ['https://rp.example.com/bye'] },
      });
      const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client' });

      const outcome = await processEndSessionRequest(deps, {
        cookie,
        parameters: parametersOf({ id_token_hint: idTokenHint, post_logout_redirect_uri: postLogoutRedirectUri }),
      });

      expect(outcome).toMatchObject({ kind: 'confirmation', error: { error: 'invalid_request', errorDescription: 'post_logout_redirect_uri is not registered' } });
      expect(confirmationOf(outcome)?.redirectTo).toBeNull();
      expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: 'alice' });
    });

    it('should ask for confirmation without a redirect when the client of the hint is not registered', async () => {
      const { deps, stores, sessionId, cookie } = await logoutRequest();
      const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client' });

      const outcome = await processEndSessionRequest(deps, {
        cookie,
        parameters: parametersOf({ id_token_hint: idTokenHint, post_logout_redirect_uri: 'https://rp.example.com/bye' }),
      });

      expect(outcome).toMatchObject({ kind: 'confirmation', error: { error: 'invalid_request', errorDescription: 'post_logout_redirect_uri is not registered' } });
      expect(confirmationOf(outcome)?.redirectTo).toBeNull();
      expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: 'alice' });
    });
  });

  // RP-Initiated Logout 1.0 §2 MUST: ask the End-User first; nothing is deleted yet.
  describe('Confirmation', () => {
    it('should ask for confirmation and keep the session without an id_token_hint', async () => {
      const { deps, stores, sessionId, cookie } = await logoutRequest();

      const outcome = await processEndSessionRequest(deps, { cookie, parameters: [] });

      expect(outcome).not.toHaveProperty('error');
      expect(confirmationOf(outcome)).toEqual({
        csrfSecret: (outcome as Extract<LogoutOutcome, { kind: 'confirmation' }>).csrfToken,
        redirectTo: null,
      });
      expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: 'alice' });
    });

    it("should ask for confirmation for a valid hint of another user and keep the hint's redirect", async () => {
      const { deps, stores, sessionId, cookie } = await logoutRequest({
        postLogoutRedirectUris: { 'rp-client': ['https://rp.example.com/bye'] },
      });
      const idTokenHint = await signIdToken({ subject: 'bob', clientId: 'rp-client' });

      const outcome = await processEndSessionRequest(deps, {
        cookie,
        parameters: parametersOf({
          id_token_hint: idTokenHint,
          post_logout_redirect_uri: 'https://rp.example.com/bye',
        }),
      });

      expect(outcome).toMatchObject({ kind: 'confirmation' });
      expect(outcome).not.toHaveProperty('error');
      expect(confirmationOf(outcome)?.redirectTo).toBe('https://rp.example.com/bye');
      expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: 'alice' });
    });

    it('should ask for confirmation without a redirect for a hint signed by another issuer', async () => {
      const { deps, cookie } = await logoutRequest({ postLogoutRedirectUris: { 'rp-client': ['https://rp.example.com/bye'] } });
      const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client', issuer: 'https://evil.example.com' });

      const outcome = await processEndSessionRequest(deps, {
        cookie,
        parameters: parametersOf({
          id_token_hint: idTokenHint,
          post_logout_redirect_uri: 'https://rp.example.com/bye',
        }),
      });

      expect(outcome).toMatchObject({ kind: 'confirmation', error: { error: 'invalid_request', errorDescription: 'id_token_hint is not valid' } });
      expect(confirmationOf(outcome)?.redirectTo).toBeNull();
    });

    // RP-Initiated Logout 1.0 §2: client_id must match the client the hint was issued to.
    it('should ask for confirmation without a redirect when client_id is not the audience of the hint', async () => {
      const { deps, cookie } = await logoutRequest({ postLogoutRedirectUris: { 'other-client': ['https://rp.example.com/bye'] } });
      const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client' });

      const outcome = await processEndSessionRequest(deps, {
        cookie,
        parameters: parametersOf({
          id_token_hint: idTokenHint,
          client_id: 'other-client',
          post_logout_redirect_uri: 'https://rp.example.com/bye',
        }),
      });

      expect(outcome).toMatchObject({ kind: 'confirmation', error: { error: 'invalid_request', errorDescription: 'id_token_hint is not valid' } });
      expect(confirmationOf(outcome)?.redirectTo).toBeNull();
    });

    // RP-Initiated Logout 1.0 §2 MUST ask without a hint; §3: no client to check the URI against, so no redirect.
    it.each([
      ['without client_id', {}],
      ['with client_id', { client_id: 'rp-client' }],
    ])('should ask for confirmation and name the missing id_token_hint for a post_logout_redirect_uri %s', async (_name, extra) => {
      const { deps, stores, sessionId, cookie } = await logoutRequest({
        postLogoutRedirectUris: { 'rp-client': ['https://rp.example.com/bye'] },
      });

      const outcome = await processEndSessionRequest(deps, {
        cookie,
        parameters: parametersOf({ post_logout_redirect_uri: 'https://rp.example.com/bye', ...extra }),
      });

      expect(outcome).toMatchObject({
        kind: 'confirmation',
        error: { error: 'invalid_request', errorDescription: 'id_token_hint is missing' },
      });
      expect(confirmationOf(outcome)?.redirectTo).toBeNull();
      expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: 'alice' });
    });

    // A request without a Cookie header names no session, so even a valid hint of alice proves no logout of this browser.
    it('should ask for confirmation and keep the session for a valid hint when the request has no Cookie header', async () => {
      const { deps, stores, sessionId, cookie } = await logoutRequest({ signedIn: false });
      const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client' });

      const outcome = await processEndSessionRequest(deps, { cookie, parameters: parametersOf({ id_token_hint: idTokenHint }) });

      expect(outcome).toMatchObject({ kind: 'confirmation' });
      expect(outcome).not.toHaveProperty('error');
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
      ).toEqual({ kind: 'completed', cookies: [buildClearedSessionCookie()], frontchannelLogoutUris: [] });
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

      expect(outcome).toMatchObject({ kind: 'confirmation', error: { error: 'invalid_request', errorDescription: 'id_token_hint is not valid' } });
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
