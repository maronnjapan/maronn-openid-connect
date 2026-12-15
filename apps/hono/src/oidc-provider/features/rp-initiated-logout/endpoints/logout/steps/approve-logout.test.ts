import { afterEach, describe, expect, it, vi } from 'vitest';
import { cookieHeaderOf, signInBrowser } from '../../../../../../test-support/browser-flows.js';
import { providerDependencies } from '../../../../../../test-support/context.js';
import { buildClearedSessionCookie } from '../../../../../cookies.js';
import type { Feature } from '../../../../feature.js';
import { buildClearedLogoutConfirmationCookie, buildLogoutConfirmationCookie } from '../../../cookies.js';
import { approveLogout } from './approve-logout.js';

// The features the ended session is handed to (session-end.ts): a test puts
// its own into this list, which stands for features/enabled.ts.
const enabled = vi.hoisted(() => ({ features: [] as Feature[] }));
vi.mock('../../../../enabled.js', () => ({ features: enabled.features }));

afterEach(() => {
  enabled.features.splice(0);
  vi.restoreAllMocks();
});

/** A feature that adds a cookie and a front-channel logout URI to the answer for every ended session. */
const FRONTCHANNEL_FEATURE: Feature = {
  id: 'frontchannel-test',
  session: {
    ended: async () => ({ cookies: ['fc=1'], frontchannelLogoutUris: ['https://rp.example.com/frontchannel'] }),
  },
};

/**
 * The dependencies of the step, and the Cookie header of a POST
 * /logout/approve from a browser with alice's OP session (unless signedIn is
 * false; the session is in the store either way) and the confirmation cookie
 * of the given confirmation (none when it is null).
 */
async function approval(input: {
  confirmation: { csrfSecret: string; redirectTo: string | null } | null;
  signedIn?: boolean;
}) {
  const { deps, stores } = await providerDependencies();
  const session = await signInBrowser(stores, 'alice');
  const cookies = [
    ...(input.signedIn === false ? [] : [session.cookie]),
    ...(input.confirmation === null ? [] : [cookieHeaderOf([buildLogoutConfirmationCookie(input.confirmation)])]),
  ];
  return {
    deps,
    stores,
    sessionId: session.sessionId,
    cookie: cookies.join('; '),
  };
}

describe('approveLogout', () => {
  // RP-Initiated Logout 1.0 §2: a forged approval (no cookie, or another secret) deletes nothing.
  describe('Invalid confirmation', () => {
    it('should answer invalid_confirmation and keep the session without the confirmation cookie', async () => {
      const { deps, stores, sessionId, cookie } = await approval({ confirmation: null });

      expect(await approveLogout(deps, { cookie, csrfToken: 'secret-1' })).toEqual({ kind: 'invalid_confirmation' });
      expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: 'alice' });
    });

    it('should answer invalid_confirmation when the request has no Cookie header', async () => {
      const { deps, stores, sessionId } = await approval({ confirmation: null });

      expect(await approveLogout(deps, { cookie: null, csrfToken: 'secret-1' })).toEqual({ kind: 'invalid_confirmation' });
      expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: 'alice' });
    });

    it('should answer invalid_confirmation when the csrf_token is not the secret of the cookie', async () => {
      const { deps, stores, sessionId, cookie } = await approval({ confirmation: { csrfSecret: 'secret-1', redirectTo: null } });

      expect(await approveLogout(deps, { cookie, csrfToken: 'secret-2' })).toEqual({ kind: 'invalid_confirmation' });
      expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: 'alice' });
    });

    it('should answer invalid_confirmation for an empty csrf_token', async () => {
      const { deps, cookie } = await approval({ confirmation: { csrfSecret: 'secret-1', redirectTo: null } });

      expect(await approveLogout(deps, { cookie, csrfToken: '' })).toEqual({ kind: 'invalid_confirmation' });
    });
  });

  describe('Confirmed', () => {
    it('should delete the session and clear both cookies', async () => {
      const { deps, stores, sessionId, cookie } = await approval({ confirmation: { csrfSecret: 'secret-1', redirectTo: null } });

      expect(await approveLogout(deps, { cookie, csrfToken: 'secret-1' })).toEqual({
        kind: 'completed',
        cookies: [buildClearedSessionCookie(), buildClearedLogoutConfirmationCookie()],
        frontchannelLogoutUris: [],
      });
      expect(await stores.browserSessionStore.get(sessionId)).toBeUndefined();
    });

    // RP-Initiated Logout 1.0 §3: the redirect decided when the screen was shown is honored.
    it('should redirect to the target the confirmation cookie carries', async () => {
      const { deps, cookie } = await approval({
        confirmation: { csrfSecret: 'secret-1', redirectTo: 'https://rp.example.com/bye?state=xyz' },
      });

      expect(await approveLogout(deps, { cookie, csrfToken: 'secret-1' })).toEqual({
        kind: 'redirect',
        location: 'https://rp.example.com/bye?state=xyz',
        cookies: [buildClearedSessionCookie(), buildClearedLogoutConfirmationCookie()],
        frontchannelLogoutUris: [],
      });
    });

    // The answer is the same whether a session existed (no session-state oracle).
    it('should answer completed the same way when the browser has no session', async () => {
      const { deps, stores, sessionId, cookie } = await approval({
        confirmation: { csrfSecret: 'secret-1', redirectTo: null },
        signedIn: false,
      });

      expect(await approveLogout(deps, { cookie, csrfToken: 'secret-1' })).toEqual({
        kind: 'completed',
        cookies: [buildClearedSessionCookie(), buildClearedLogoutConfirmationCookie()],
        frontchannelLogoutUris: [],
      });
      expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: 'alice' });
    });

    // OIDC Front-Channel Logout 1.0 §3: the features learn of the ended session; their cookies follow the
    // two cleared cookies and the logout page opens their URIs.
    it('should add the cookies and the front-channel logout URIs of the features to a redirect and to completed', async () => {
      enabled.features.push(FRONTCHANNEL_FEATURE);
      const redirecting = await approval({ confirmation: { csrfSecret: 'secret-1', redirectTo: 'https://rp.example.com/bye' } });
      const completing = await approval({ confirmation: { csrfSecret: 'secret-1', redirectTo: null } });

      expect(await approveLogout(redirecting.deps, { cookie: redirecting.cookie, csrfToken: 'secret-1' })).toEqual({
        kind: 'redirect',
        location: 'https://rp.example.com/bye',
        cookies: [buildClearedSessionCookie(), buildClearedLogoutConfirmationCookie(), 'fc=1'],
        frontchannelLogoutUris: ['https://rp.example.com/frontchannel'],
      });
      expect(await approveLogout(completing.deps, { cookie: completing.cookie, csrfToken: 'secret-1' })).toEqual({
        kind: 'completed',
        cookies: [buildClearedSessionCookie(), buildClearedLogoutConfirmationCookie(), 'fc=1'],
        frontchannelLogoutUris: ['https://rp.example.com/frontchannel'],
      });
    });

    // The session is already deleted when the hooks run: a failing hook does not undo the logout.
    it('should log the browser out when a feature fails at the ended session', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      enabled.features.push({ id: 'broken', session: { ended: () => Promise.reject(new Error('unreachable')) } });
      const { deps, stores, sessionId, cookie } = await approval({ confirmation: { csrfSecret: 'secret-1', redirectTo: null } });

      expect(await approveLogout(deps, { cookie, csrfToken: 'secret-1' })).toEqual({
        kind: 'completed',
        cookies: [buildClearedSessionCookie(), buildClearedLogoutConfirmationCookie()],
        frontchannelLogoutUris: [],
      });
      expect(await stores.browserSessionStore.get(sessionId)).toBeUndefined();
    });
  });
});
