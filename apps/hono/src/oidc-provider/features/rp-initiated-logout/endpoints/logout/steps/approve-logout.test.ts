import { describe, expect, it } from 'vitest';
import { cookieHeaderOf, signInBrowser } from '../../../../../../test-support/browser-flows.js';
import { buildClearedSessionCookie } from '../../../../../cookies.js';
import { createEmptyDatabase } from '../../../../../db/memory/database.js';
import { createProviderStores } from '../../../../../db/memory/stores.js';
import { buildClearedLogoutConfirmationCookie, buildLogoutConfirmationCookie } from '../../../cookies.js';
import { approveLogout } from './approve-logout.js';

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
  const stores = createProviderStores(createEmptyDatabase());
  const session = await signInBrowser(stores, 'alice');
  const cookies = [
    ...(input.signedIn === false ? [] : [session.cookie]),
    ...(input.confirmation === null ? [] : [cookieHeaderOf([buildLogoutConfirmationCookie(input.confirmation)])]),
  ];
  return {
    deps: { browserSessionStore: stores.browserSessionStore },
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
      });
      expect(await stores.browserSessionStore.get(sessionId)).toMatchObject({ subject: 'alice' });
    });
  });
});
