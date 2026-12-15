import { describe, expect, it } from 'vitest';
import type { ClientInfo } from '@maronn-openid-connect/core';
import { TEST_ISSUER } from '../../../test-support/context.js';
import { createProviderConfig } from '../../config.js';
import { frontchannelLogoutUrisOf } from './logout-uris.js';

const SID = 'sid-of-the-session';
const REDIRECT_URIS = ['https://rp.example.com/callback'];

/** The dependencies the function reads, with the clients it finds by client_id. */
function dependenciesWith(clients: readonly ClientInfo[]) {
  return {
    config: createProviderConfig({ issuer: TEST_ISSUER }),
    clientResolver: {
      findClient: async (clientId: string) => clients.find((client) => client.clientId === clientId) ?? null,
    },
  };
}

/** The iss and sid query parameters of a URI. */
function issAndSidOf(uri: string | undefined): [string | null, string | null] {
  const params = new URL(uri ?? 'https://invalid.example').searchParams;
  return [params.get('iss'), params.get('sid')];
}

describe('frontchannelLogoutUrisOf', () => {
  // Front-Channel Logout 1.0 §3: every client of the session that registered a logout URI, the static ones
  // (RegisteredClient) and those of POST /register (registrationMetadata).
  it('should return the logout URI of every client of the session that registered one, in the order of the session', async () => {
    const deps = dependenciesWith([
      { clientId: 'static-rp', redirectUris: REDIRECT_URIS, frontchannelLogoutUri: 'https://rp.example.com/fc' } as ClientInfo,
      { clientId: 'dcr-rp', redirectUris: ['https://dcr.example.com/cb'], registrationMetadata: { frontchannel_logout_uri: 'https://dcr.example.com/fc' } } as ClientInfo,
    ]);

    const { frontchannelLogoutUris } = await frontchannelLogoutUrisOf(deps, { sid: SID, clientIds: ['dcr-rp', 'static-rp'] });

    expect(frontchannelLogoutUris.map((uri) => new URL(uri).origin + new URL(uri).pathname)).toEqual([
      'https://dcr.example.com/fc',
      'https://rp.example.com/fc',
    ]);
  });

  // Front-Channel Logout 1.0 §2 (案 A of the ledger case iss-and-sid-parameters): iss is the issuer and sid the sid
  // of the ID Tokens of the session, added after the registered query, whatever frontchannel_logout_session_required says.
  it.each([
    ['registered frontchannel_logout_session_required true', { frontchannelLogoutSessionRequired: true }],
    ['registered frontchannel_logout_session_required false', { frontchannelLogoutSessionRequired: false }],
    ['did not register frontchannel_logout_session_required', {}],
  ])('should add iss and sid and keep the registered query for a client that %s', async (_name, metadata) => {
    const deps = dependenciesWith([
      { clientId: 'rp', redirectUris: REDIRECT_URIS, frontchannelLogoutUri: 'https://rp.example.com/fc?tenant=a', ...metadata } as ClientInfo,
    ]);

    const { frontchannelLogoutUris } = await frontchannelLogoutUrisOf(deps, { sid: SID, clientIds: ['rp'] });

    expect(frontchannelLogoutUris).toEqual([
      `https://rp.example.com/fc?tenant=a&iss=${encodeURIComponent(TEST_ISSUER)}&sid=${SID}`,
    ]);
    expect(issAndSidOf(frontchannelLogoutUris[0])).toEqual([TEST_ISSUER, SID]);
  });

  // Only the clients that registered a URI are opened; an unknown client is not an error.
  it('should skip a client it does not find and a client without a logout URI', async () => {
    const deps = dependenciesWith([
      { clientId: 'without-uri', redirectUris: REDIRECT_URIS },
      { clientId: 'rp', redirectUris: REDIRECT_URIS, frontchannelLogoutUri: 'https://rp.example.com/fc' } as ClientInfo,
    ]);

    const { frontchannelLogoutUris } = await frontchannelLogoutUrisOf(deps, { sid: SID, clientIds: ['deleted-client', 'without-uri', 'rp'] });

    expect(frontchannelLogoutUris).toHaveLength(1);
    expect(frontchannelLogoutUris[0]).toMatch(/^https:\/\/rp\.example\.com\/fc\?/);
  });

  // A URI of another scheme in an iframe src could run script on the origin of the OP.
  it('should skip a URI whose scheme is neither https nor http, and keep the other clients', async () => {
    const deps = dependenciesWith([
      { clientId: 'script', redirectUris: REDIRECT_URIS, frontchannelLogoutUri: 'javascript:alert(document.domain)//' } as ClientInfo,
      { clientId: 'relative', redirectUris: REDIRECT_URIS, frontchannelLogoutUri: '/fc' } as ClientInfo,
      { clientId: 'rp', redirectUris: REDIRECT_URIS, frontchannelLogoutUri: 'https://rp.example.com/fc' } as ClientInfo,
    ]);

    const { frontchannelLogoutUris } = await frontchannelLogoutUrisOf(deps, { sid: SID, clientIds: ['script', 'relative', 'rp'] });

    expect(frontchannelLogoutUris).toEqual([`https://rp.example.com/fc?iss=${encodeURIComponent(TEST_ISSUER)}&sid=${SID}`]);
  });

  // The logout endpoint shows its page without iframes when no client registered a URI.
  it('should return no URI for a session without clients', async () => {
    const result = await frontchannelLogoutUrisOf(dependenciesWith([]), { sid: SID, clientIds: [] });

    expect(result).toEqual({ frontchannelLogoutUris: [] });
  });
});
