import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { providerDependencies } from '../../../../test-support/context.js';
import { establishBrowserSession } from './establish-session.js';

const LOGIN_METHODS = [
  { method: 'password', amr: ['pwd'], time: 1767225590 },
  { method: 'totp', amr: ['otp'], time: 1767225600 },
];

describe('establishBrowserSession', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-01T00:00:00.500Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  // OIDC Core 1.0 §3.1.2.3 / §2: auth_time is the login time in whole seconds.
  it('should store a browser session for the subject with the login time in seconds', async () => {
    const { deps, db } = await providerDependencies();

    const { sessionId, authTime } = await establishBrowserSession(deps, 'alice', LOGIN_METHODS);

    expect(authTime).toBe(1767225600);
    expect(db.browserSessions.get(sessionId)).toEqual({ subject: 'alice', authTime: 1767225600 });
  });

  // The loginPolicy decides from this record whether a later request can reuse the session.
  it('should store the completed login methods with the session of a provider with a loginPolicy', async () => {
    const { deps, db } = await providerDependencies({ options: { loginPolicy: () => ({ complete: true }) } });

    const { sessionId } = await establishBrowserSession(deps, 'alice', LOGIN_METHODS);

    expect(db.browserSessions.get(sessionId)).toEqual({
      subject: 'alice',
      authTime: 1767225600,
      loginMethods: LOGIN_METHODS,
    });
  });

  it('should mint an unguessable base64url session id of 32 random bytes', async () => {
    const { deps } = await providerDependencies();

    const { sessionId } = await establishBrowserSession(deps, 'alice', LOGIN_METHODS);

    expect(sessionId).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('should mint a new session id for every login', async () => {
    const { deps, db } = await providerDependencies();

    const first = await establishBrowserSession(deps, 'alice', LOGIN_METHODS);
    const second = await establishBrowserSession(deps, 'alice', LOGIN_METHODS);

    expect(second.sessionId).not.toBe(first.sessionId);
    expect(db.browserSessions.size).toBe(2);
  });
});
