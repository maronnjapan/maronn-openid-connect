import { describe, expect, it } from 'vitest';
import { providerDependencies, TEST_ISSUER } from '../../../../test-support/context';
import { createProviderConfig } from '../../config';
import { registerClient } from '../../db/memory/clients';
import { createEmptyDatabase } from '../../db/memory/database';
import { discoveryOf, identifiesSessionsOf, type SessionEndedInput } from '../feature';
import { frontchannelLogout } from './feature';

const FRONTCHANNEL_LOGOUT_URI = 'https://rp.example.com/frontchannel_logout?tenant=a';

describe('frontchannelLogout', () => {
  it('should be the frontchannel-logout feature, with discovery and the session hooks only', () => {
    expect(frontchannelLogout).toEqual({
      id: 'frontchannel-logout',
      discovery: frontchannelLogout.discovery,
      session: { identifiesSessions: true, ended: frontchannelLogout.session.ended },
    });
  });

  // Front-Channel Logout 1.0 §3: both members true; sid joins claims_supported (OIDC Discovery 1.0 §3).
  it('should advertise front-channel logout with iss and sid, and add sid to the claims of the provider', () => {
    const config = createProviderConfig({ issuer: TEST_ISSUER });

    expect(discoveryOf([frontchannelLogout], { claims_supported: ['sub', 'iss'] }, TEST_ISSUER, config)).toEqual({
      claims_supported: ['sub', 'iss', 'sid'],
      frontchannel_logout_supported: true,
      frontchannel_logout_session_supported: true,
    });
  });

  // Front-Channel Logout 1.0 §3: the ID Tokens carry sid and the sessions record their clients.
  it('should have the provider identify the browser sessions to the clients', () => {
    expect(identifiesSessionsOf([frontchannelLogout])).toBe(true);
  });

  // Front-Channel Logout 1.0 §2: the hook returns the logout URIs with iss and sid, and no cookie.
  it('should return the logout URIs of the clients of the ended session, with iss and sid', async () => {
    const db = createEmptyDatabase();
    await registerClient(db, {
      clientId: 'rp-client',
      redirectUris: ['https://rp.example.com/callback'],
      frontchannelLogoutUri: FRONTCHANNEL_LOGOUT_URI,
    });
    const { deps } = await providerDependencies({ db });

    // What session-end.ts hands every session.ended hook.
    const input: SessionEndedInput = { sessionId: 'session-1', sid: 'sid-1', subject: 'alice', clientIds: ['rp-client'] };

    const result = await frontchannelLogout.session.ended(deps, input);

    expect(result).toEqual({
      frontchannelLogoutUris: [`${FRONTCHANNEL_LOGOUT_URI}&iss=${encodeURIComponent(TEST_ISSUER)}&sid=sid-1`],
    });
  });
});
