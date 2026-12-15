import { afterEach, describe, expect, it, vi } from 'vitest';
import { providerDependencies } from '../test-support/context.js';
import { signInBrowser } from '../test-support/browser-flows.js';
import type { Feature, SessionEndedDependencies, SessionEndedInput, SessionEndedResult } from './features/feature.js';
import { endBrowserSession } from './session-end.js';
import { sessionIdClaimOf } from './session.js';

// The features endBrowserSession() hands the ended session to: each test puts
// its own into this list, which stands for features/enabled.ts.
const enabled = vi.hoisted(() => ({ features: [] as Feature[] }));
vi.mock('./features/enabled.js', () => ({ features: enabled.features }));

/** A feature whose session.ended hook is the given function. */
function featureEnding(
  id: string,
  ended: (deps: SessionEndedDependencies, input: SessionEndedInput) => Promise<SessionEndedResult>,
): Feature {
  return { id, session: { ended } };
}

/** The dependencies of the provider, and alice's browser session that logged into rp-1 and rp-2. */
async function signedIn() {
  const { deps, stores } = await providerDependencies();
  const { sessionId } = await signInBrowser(stores, 'alice');
  await stores.browserSessionStore.addClient(sessionId, 'rp-1');
  await stores.browserSessionStore.addClient(sessionId, 'rp-2');
  return { deps, stores, sessionId };
}

afterEach(() => {
  enabled.features.splice(0);
  vi.restoreAllMocks();
});

describe('endBrowserSession', () => {
  // RP-Initiated Logout 1.0 §2 / Back-Channel Logout 1.0 §2.3: the hooks learn whom the session logged in,
  // which the store forgets with the session.
  it('should delete the session and hand its sid, End-User and clients to the session.ended hook', async () => {
    const { deps, stores, sessionId } = await signedIn();
    // The hook runs once the session is gone: it records what the store still had.
    const storedAtHook: unknown[] = [];
    const ended = vi.fn(async (_deps: SessionEndedDependencies, input: SessionEndedInput): Promise<SessionEndedResult> => {
      storedAtHook.push(await stores.browserSessionStore.get(input.sessionId));
      return {};
    });
    enabled.features.push(featureEnding('logout-notifier', ended));

    const result = await endBrowserSession(deps, sessionId);

    expect(result).toEqual({ cookies: [], frontchannelLogoutUris: [] });
    expect(await stores.browserSessionStore.get(sessionId)).toBeUndefined();
    expect(await stores.browserSessionStore.listClients(sessionId)).toEqual([]);
    expect(storedAtHook).toEqual([undefined]);
    expect(ended.mock.calls[0]![0]).toBe(deps);
    expect(ended.mock.calls[0]![1]).toEqual({
      sessionId,
      sid: await sessionIdClaimOf(sessionId),
      subject: 'alice',
      clientIds: ['rp-1', 'rp-2'],
    });
  });

  // OIDC Front-Channel Logout 1.0 §3: the logout page opens the URIs; the cookies go on the answer.
  it('should return the cookies and the front-channel logout URIs of the hooks in the order of the features', async () => {
    const { deps, sessionId } = await signedIn();
    enabled.features.push(
      featureEnding('first', async () => ({ cookies: ['a=1'], frontchannelLogoutUris: ['https://rp-1.example.com/fc'] })),
      { id: 'without-hook' },
      featureEnding('second', async () => ({ cookies: ['b=2'], frontchannelLogoutUris: ['https://rp-2.example.com/fc'] })),
    );

    expect(await endBrowserSession(deps, sessionId)).toEqual({
      cookies: ['a=1', 'b=2'],
      frontchannelLogoutUris: ['https://rp-1.example.com/fc', 'https://rp-2.example.com/fc'],
    });
  });

  // The session is already deleted: a failing hook must not make the logout look failed, nor drop
  // what the other features add. Its error may carry a client's URI or a token, so it is not logged.
  it('should leave out a hook that throws, go on with the next feature and log only the id of the feature', async () => {
    const { deps, stores, sessionId } = await signedIn();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    enabled.features.push(
      featureEnding('broken', async () => {
        throw new Error('https://rp-1.example.com/fc?token=secret');
      }),
      featureEnding('working', async () => ({ cookies: ['b=2'], frontchannelLogoutUris: ['https://rp-2.example.com/fc'] })),
    );

    const result = await endBrowserSession(deps, sessionId);

    expect(result).toEqual({ cookies: ['b=2'], frontchannelLogoutUris: ['https://rp-2.example.com/fc'] });
    expect(await stores.browserSessionStore.get(sessionId)).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toContain('broken');
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secret');
  });

  // Without the End-User of the session no hook can tell whom to log out.
  it('should delete the clients of a session the store no longer has, and call no hook', async () => {
    const { deps, stores } = await providerDependencies();
    await stores.browserSessionStore.addClient('expired-session', 'rp-1');
    const ended = vi.fn(async () => ({}));
    enabled.features.push(featureEnding('logout-notifier', ended));

    const result = await endBrowserSession(deps, 'expired-session');

    expect(result).toEqual({ cookies: [], frontchannelLogoutUris: [] });
    expect(await stores.browserSessionStore.listClients('expired-session')).toEqual([]);
    expect(ended).not.toHaveBeenCalled();
  });

  it.each([
    ['no session id', undefined],
    ['an empty session id', ''],
  ])('should delete nothing and call no hook for %s', async (_name, sessionId) => {
    const { deps, stores } = await providerDependencies();
    const remove = vi.spyOn(stores.browserSessionStore, 'delete');
    const ended = vi.fn(async () => ({}));
    enabled.features.push(featureEnding('logout-notifier', ended));

    expect(await endBrowserSession(deps, sessionId)).toEqual({ cookies: [], frontchannelLogoutUris: [] });
    expect(remove).not.toHaveBeenCalled();
    expect(ended).not.toHaveBeenCalled();
  });
});
