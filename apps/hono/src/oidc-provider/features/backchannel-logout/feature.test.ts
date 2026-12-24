import { afterEach, describe, expect, it, vi } from 'vitest';
import { signIdToken, signInBrowser } from '../../../test-support/browser-flows.js';
import { mountRoutes, providerDependencies, requestTo, TEST_ISSUER } from '../../../test-support/context.js';
import { decodeJwt } from '../../../test-support/token.js';
import { createProviderConfig } from '../../config.js';
import { registerClient } from '../../db/memory/clients.js';
import { createEmptyDatabase } from '../../db/memory/database.js';
import { createProviderStores } from '../../db/memory/stores.js';
import { sessionIdClaimOf } from '../../session.js';
import { discoveryOf, identifiesSessionsOf } from '../feature.js';
import { logoutApproveRoute, logoutRoute } from '../rp-initiated-logout/endpoints/logout/page.js';
import { backchannelLogout } from './feature.js';

/** A fetch that answers every request with 200, and records the requests. */
function recordingFetch() {
  return vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(null, { status: 200 }));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('backchannelLogout', () => {
  it('should be the backchannel-logout feature, with discovery and the session hooks only', () => {
    expect(backchannelLogout).toEqual({
      id: 'backchannel-logout',
      discovery: backchannelLogout.discovery,
      session: { identifiesSessions: true, ended: backchannelLogout.session.ended },
    });
  });

  // Back-Channel Logout 1.0 §2.1: both members true; sid joins claims_supported (OIDC Discovery 1.0 §3).
  it('should advertise back-channel logout with sid, and add sid to the claims of the provider', () => {
    const config = createProviderConfig({ issuer: TEST_ISSUER });

    expect(discoveryOf([backchannelLogout], { claims_supported: ['sub', 'iss'] }, TEST_ISSUER, config)).toEqual({
      claims_supported: ['sub', 'iss', 'sid'],
      backchannel_logout_supported: true,
      backchannel_logout_session_supported: true,
    });
  });

  // Back-Channel Logout 1.0 §2.1 / §2.3: the ID Tokens carry sid and the sessions record their clients.
  it('should have the provider identify the browser sessions to the clients', () => {
    expect(identifiesSessionsOf([backchannelLogout])).toBe(true);
  });

  // Back-Channel Logout 1.0 §2.5: the hook sends the tokens and adds no cookie and no iframe to the answer.
  it('should POST the Logout Tokens when a session ends and add nothing to the answer of the logout endpoint', async () => {
    const fetch = recordingFetch();
    const db = createEmptyDatabase();
    await registerClient(db, {
      clientId: 'rp-client',
      redirectUris: ['https://rp.example.com/callback'],
      backchannelLogoutUri: 'https://rp.example.com/bc',
    });
    const { deps } = await providerDependencies({ db, options: { outboundFetch: fetch } });

    const result = await backchannelLogout.session.ended(deps, {
      sessionId: 'session-1',
      sid: 'sid-1',
      subject: 'alice',
      clientIds: ['rp-client'],
    });

    expect(result).toEqual({});
    expect(fetch.mock.calls.map(([uri]) => uri)).toEqual(['https://rp.example.com/bc']);
  });

  // Back-Channel Logout 1.0 §2.4 / §2.6: the RP matches sub and sid of the Logout Token against those of its ID
  // Tokens; both come from the session the end session endpoint ended.
  it('should tell the clients of the session the logout endpoint ended, with the sid of their ID Tokens', async () => {
    const fetch = recordingFetch();
    const db = createEmptyDatabase();
    await registerClient(db, {
      clientId: 'rp-client',
      redirectUris: ['https://rp.example.com/callback'],
      backchannelLogoutUri: 'https://rp.example.com/bc',
    });
    const stores = createProviderStores(db);
    const session = await signInBrowser(stores, 'alice');
    await stores.browserSessionStore.addClient(session.sessionId, 'rp-client');
    const app = mountRoutes([logoutRoute, logoutApproveRoute], { db, options: { outboundFetch: fetch } });
    const idTokenHint = await signIdToken({ subject: 'alice', clientId: 'rp-client' });

    const response = await app.request(requestTo(`/logout?${new URLSearchParams({ id_token_hint: idTokenHint })}`, { headers: { Cookie: session.cookie } }));
    const [uri, init] = fetch.mock.calls[0] ?? [];
    const token = new URLSearchParams(String(init?.body)).get('logout_token') ?? '';

    expect(response.status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(uri).toBe('https://rp.example.com/bc');
    expect(decodeJwt(token).payload).toMatchObject({
      iss: TEST_ISSUER,
      aud: 'rp-client',
      sub: 'alice',
      sid: await sessionIdClaimOf(session.sessionId),
    });
  });
});
