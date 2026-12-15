import { afterEach, describe, expect, it, vi } from 'vitest';
import { providerDependencies } from '../test-support/context.js';
import { defineFeature, type Feature } from './features/feature.js';
import { recordLoggedInClient } from './logged-in-clients.js';

/**
 * The features identifiesSessionsOf() (features/feature.ts) reads: those of
 * this app (features/enabled.ts) unless a test sets its own list. The reader
 * is replaced rather than the list: the features the list imports import
 * modules that read it (logged-in-clients.ts, the tokens of the Implicit and
 * Hybrid Flows), and a mock of the list does not reach a module loaded while
 * the list itself is loaded.
 */
const sessionFeatures = vi.hoisted(() => ({ list: undefined as readonly Feature[] | undefined }));
vi.mock('./features/feature.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./features/feature.js')>();
  return {
    ...actual,
    identifiesSessionsOf: (features: readonly Feature[]) => actual.identifiesSessionsOf(sessionFeatures.list ?? features),
  };
});

const identifyingSessions = defineFeature({ id: 'logout-notification', session: { identifiesSessions: true } });

afterEach(() => {
  sessionFeatures.list = undefined;
});

describe('recordLoggedInClient', () => {
  // OIDC Back-Channel Logout 1.0 §2.3: the OP keeps track of the clients a session logged into.
  it('should record the client in the browser session when a feature identifies the browser sessions', async () => {
    sessionFeatures.list = [defineFeature({ id: 'other' }), identifyingSessions];
    const { deps, db } = await providerDependencies();

    await recordLoggedInClient(deps, 'session-1', 'rp-1');
    await recordLoggedInClient(deps, 'session-1', 'rp-2');

    expect(await deps.browserSessionStore.listClients('session-1')).toEqual(['rp-1', 'rp-2']);
    expect(db.browserSessionClients.size).toBe(1);
  });

  // Without a logout feature the provider keeps what it kept before: no record of the clients.
  it('should record nothing when no feature identifies the browser sessions', async () => {
    sessionFeatures.list = [defineFeature({ id: 'other' }), defineFeature({ id: 'quiet', session: { identifiesSessions: false } })];
    const { deps, db } = await providerDependencies();

    await recordLoggedInClient(deps, 'session-1', 'rp-1');

    expect(db.browserSessionClients.size).toBe(0);
  });

  // A sessionResolver of the application may leave the session id out (core SessionInfo).
  it('should record nothing when the session id is not known', async () => {
    sessionFeatures.list = [identifyingSessions];
    const { deps, db } = await providerDependencies();

    await recordLoggedInClient(deps, undefined, 'rp-1');

    expect(db.browserSessionClients.size).toBe(0);
  });
});
