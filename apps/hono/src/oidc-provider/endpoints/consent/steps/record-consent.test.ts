import type { AuthorizationCodeData } from '@maronn-openid-connect/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { providerDependencies } from '../../../../test-support/context.js';
import { REDIRECT_URI, TRANSACTION_ID, sampleTransaction } from '../../../../test-support/screens.js';
import { recordConsentDecision } from './record-consent.js';
import { defineFeature, type Feature } from '../../../features/feature.js';
/**
 * The features identifiesSessionsOf() (features/feature.ts) reads: those of
 * this app (features/enabled.ts) unless a test sets its own list. The reader
 * is replaced rather than the list: the features the list imports import
 * modules that read it (logged-in-clients.ts, the tokens of the Implicit and
 * Hybrid Flows), and a mock of the list does not reach a module loaded while
 * the list itself is loaded.
 */
const sessionFeatures = vi.hoisted(() => ({ list: undefined as readonly Feature[] | undefined }));
vi.mock('../../../features/feature.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../features/feature.js')>();
  return {
    ...actual,
    identifiesSessionsOf: (features: readonly Feature[]) => actual.identifiesSessionsOf(sessionFeatures.list ?? features),
  };
});

/** A feature that has the provider identify the browser sessions to the clients (a logout feature). */
const identifyingSessions = defineFeature({ id: 'logout-notification', session: { identifiesSessions: true } });

const session = { subject: 'alice', authTime: 1700000000, sessionId: 'sid-1' };

const authCodeData: AuthorizationCodeData = {
  code: 'code-1',
  grantId: 'grant-1',
  clientId: 'client-1',
  redirectUri: REDIRECT_URI,
  redirectUriExplicit: true,
  scope: ['openid', 'profile'],
  subject: 'alice',
  used: false,
  expiresAt: 1700000300,
};

describe('recordConsentDecision', () => {
  afterEach(() => {
    sessionFeatures.list = undefined;
  });

  // OIDC Core 1.0 §3.1.2.1: a later prompt=none confirms the consent without UI.
  it('should record the granted scopes so a later request finds the consent', async () => {
    const { deps, stores } = await providerDependencies();

    await recordConsentDecision(deps, TRANSACTION_ID, sampleTransaction(), session, authCodeData, ['openid', 'profile']);

    expect(await stores.consentStore.hasConsent('alice', 'client-1', ['openid', 'profile'])).toBe(true);
  });

  it('should record the grant of the code under the consent', async () => {
    const { deps, db } = await providerDependencies();

    await recordConsentDecision(deps, TRANSACTION_ID, sampleTransaction(), session, authCodeData, ['openid']);

    expect([...(db.consentGrants.get('alice')?.get('client-1') ?? [])]).toEqual(['grant-1']);
  });

  it('should discard the login hand-off and keep the browser session', async () => {
    const { deps, db, stores } = await providerDependencies();
    await stores.authSessionStore.set(TRANSACTION_ID, session);
    await stores.browserSessionStore.set('sid-1', { subject: 'alice', authTime: 1700000000 });

    await recordConsentDecision(deps, TRANSACTION_ID, sampleTransaction(), session, authCodeData, ['openid']);

    expect(db.authSessions.has(TRANSACTION_ID)).toBe(false);
    expect(db.browserSessions.has('sid-1')).toBe(true);
  });

  it('should work with a consentResolver that implements only recordConsent', async () => {
    const { deps } = await providerDependencies();
    const recordConsent = vi.fn(async () => {});
    deps.consentResolver = { hasConsent: async () => false, recordConsent };

    await recordConsentDecision(deps, TRANSACTION_ID, sampleTransaction(), session, authCodeData, ['openid']);

    expect(recordConsent).toHaveBeenCalledWith('alice', 'client-1', ['openid']);
  });

  // OIDC Back-Channel Logout 1.0 §2.3: the logout endpoint tells the clients the session logged into.
  it('should record the client in the browser session of the login when a feature identifies the browser sessions', async () => {
    sessionFeatures.list = [identifyingSessions];
    const { deps, stores } = await providerDependencies();

    await recordConsentDecision(deps, TRANSACTION_ID, sampleTransaction(), session, authCodeData, ['openid']);

    expect(await stores.browserSessionStore.listClients('sid-1')).toEqual(['client-1']);
  });

  it('should record no client in the browser session when no feature identifies the browser sessions', async () => {
    sessionFeatures.list = [defineFeature({ id: 'other' })];
    const { deps, db } = await providerDependencies();

    await recordConsentDecision(deps, TRANSACTION_ID, sampleTransaction(), session, authCodeData, ['openid']);

    expect(db.browserSessionClients.size).toBe(0);
  });
});
