import { describe, expect, it } from 'vitest';
import { TRANSACTION_ID, sampleTransaction } from '../../../../test-support/screens.js';
import { createEmptyDatabase } from '../../../db/memory/database.js';
import { createProviderStores } from '../../../db/memory/stores.js';
import { discardSessionForFreshLogin } from './discard-session-for-fresh-login.js';

/** The Cookie header of the browser that holds session sid-1. */
const SESSION_COOKIE = { cookie: 'session_id=sid-1' };

/** The session stores of a provider with sessions sid-1 and sid-other, and a login hand-off for the transaction. */
async function setUp() {
  const db = createEmptyDatabase();
  const { authSessionStore, browserSessionStore } = createProviderStores(db);
  await browserSessionStore.set('sid-1', { subject: 'alice', authTime: 1700000000 });
  await browserSessionStore.set('sid-other', { subject: 'bob', authTime: 1700000000 });
  await authSessionStore.set(TRANSACTION_ID, { subject: 'alice', authTime: 1700000000, sessionId: 'sid-1' });
  return { deps: { authSessionStore, browserSessionStore }, db };
}

describe('discardSessionForFreshLogin', () => {
  // OIDC Core 1.0 §3.1.2.1: prompt=login requires the End-User to authenticate again.
  it('should discard the hand-off and the browser session for prompt=login', async () => {
    const { deps, db } = await setUp();

    await discardSessionForFreshLogin(deps, SESSION_COOKIE, TRANSACTION_ID, sampleTransaction({ prompt: 'login' }));

    expect(db.authSessions.has(TRANSACTION_ID)).toBe(false);
    expect([...db.browserSessions.keys()]).toEqual(['sid-other']);
  });

  // OIDC Core 1.0 §3.1.2.1: prompt is a space-delimited list.
  it('should discard them when login is one value of a space-delimited prompt', async () => {
    const { deps, db } = await setUp();

    await discardSessionForFreshLogin(
      deps,
      SESSION_COOKIE,
      TRANSACTION_ID,
      sampleTransaction({ prompt: ' consent  login ' }),
    );

    expect(db.authSessions.has(TRANSACTION_ID)).toBe(false);
    expect(db.browserSessions.has('sid-1')).toBe(false);
  });

  it('should discard them for prompt=select_account', async () => {
    const { deps, db } = await setUp();

    await discardSessionForFreshLogin(
      deps,
      SESSION_COOKIE,
      TRANSACTION_ID,
      sampleTransaction({ prompt: 'select_account' }),
    );

    expect(db.authSessions.has(TRANSACTION_ID)).toBe(false);
    expect(db.browserSessions.has('sid-1')).toBe(false);
  });

  it('should keep both for a transaction without prompt', async () => {
    const { deps, db } = await setUp();

    await discardSessionForFreshLogin(deps, SESSION_COOKIE, TRANSACTION_ID, sampleTransaction());

    expect(db.authSessions.has(TRANSACTION_ID)).toBe(true);
    expect([...db.browserSessions.keys()]).toEqual(['sid-1', 'sid-other']);
  });

  it('should keep both for prompt=consent', async () => {
    const { deps, db } = await setUp();

    await discardSessionForFreshLogin(deps, SESSION_COOKIE, TRANSACTION_ID, sampleTransaction({ prompt: 'consent' }));

    expect(db.authSessions.has(TRANSACTION_ID)).toBe(true);
    expect(db.browserSessions.has('sid-1')).toBe(true);
  });

  it('should discard only the hand-off when the browser has no session cookie', async () => {
    const { deps, db } = await setUp();

    await discardSessionForFreshLogin(
      deps,
      { cookie: 'theme=dark' },
      TRANSACTION_ID,
      sampleTransaction({ prompt: 'login' }),
    );

    expect(db.authSessions.has(TRANSACTION_ID)).toBe(false);
    expect([...db.browserSessions.keys()]).toEqual(['sid-1', 'sid-other']);
  });

  it('should discard only the hand-off when the request has no Cookie header', async () => {
    const { deps, db } = await setUp();

    await discardSessionForFreshLogin(deps, { cookie: null }, TRANSACTION_ID, sampleTransaction({ prompt: 'login' }));

    expect(db.authSessions.has(TRANSACTION_ID)).toBe(false);
    expect([...db.browserSessions.keys()]).toEqual(['sid-1', 'sid-other']);
  });
});
