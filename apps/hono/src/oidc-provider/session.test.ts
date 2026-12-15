import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { sessionIdClaimOf } from './session.js';

/** A session id as establishBrowserSession() makes one: 32 random bytes in base64url. */
const SESSION_ID = 'k3P1q9Zr8VbX2mN7tY4wL0sD6fG5hJ1aQe3uI8oR2cM';

describe('sessionIdClaimOf', () => {
  // OIDC Front-Channel Logout 1.0 §3 / Back-Channel Logout 1.0 §2.1: the sid of the ID Tokens and of the
  // logout notifications identifies the same session, so the same session id always gives the same sid.
  it('should give the same sid for the same session id, and another one for another session id', async () => {
    const first = await sessionIdClaimOf(SESSION_ID);
    const again = await sessionIdClaimOf(SESSION_ID);
    const other = await sessionIdClaimOf(`${SESSION_ID}x`);

    expect(again).toBe(first);
    expect(other).not.toBe(first);
  });

  // The session id is a bearer secret of the browser: the sid is its one-way hash, never the id itself.
  it('should be the unpadded base64url of the SHA-256 of sid: and the session id', async () => {
    const expected = createHash('sha256').update(`sid:${SESSION_ID}`).digest('base64url');

    const sid = await sessionIdClaimOf(SESSION_ID);

    expect(sid).toBe(expected);
    expect(sid).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(sid).not.toContain(SESSION_ID);
  });

  // The prefix keeps the sid apart from a plain SHA-256 of the session id that another use of it may compute.
  it('should differ from the plain SHA-256 of the session id', async () => {
    const plain = createHash('sha256').update(SESSION_ID).digest('base64url');

    expect(await sessionIdClaimOf(SESSION_ID)).not.toBe(plain);
  });
});
