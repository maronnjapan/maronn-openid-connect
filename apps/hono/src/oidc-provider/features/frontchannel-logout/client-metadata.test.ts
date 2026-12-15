import { describe, expect, it } from 'vitest';
import { frontchannelLogoutUriOf, isOpenableFrontchannelLogoutUri } from './client-metadata.js';

const CLIENT = { clientId: 'rp-client', redirectUris: ['https://rp.example.com/callback'] };
const LOGOUT_URI = 'https://rp.example.com/frontchannel_logout';

describe('frontchannelLogoutUriOf', () => {
  // Front-Channel Logout 1.0 §2: a client of the settings or the database registers it as frontchannelLogoutUri.
  it('should return the frontchannelLogoutUri of a registered client', () => {
    const client = { ...CLIENT, frontchannelLogoutUri: LOGOUT_URI };

    expect(frontchannelLogoutUriOf(client)).toBe(LOGOUT_URI);
  });

  // A client of POST /register keeps its metadata under the names of the wire (dynamic-client-registration).
  it('should return the frontchannel_logout_uri of the registration metadata of a dynamically registered client', () => {
    const client = { ...CLIENT, registrationMetadata: { frontchannel_logout_uri: LOGOUT_URI } };

    expect(frontchannelLogoutUriOf(client)).toBe(LOGOUT_URI);
  });

  it('should prefer the member to the registration metadata when a client has both', () => {
    const client = {
      ...CLIENT,
      frontchannelLogoutUri: 'https://rp.example.com/member',
      registrationMetadata: { frontchannel_logout_uri: 'https://rp.example.com/metadata' },
    };

    expect(frontchannelLogoutUriOf(client)).toBe('https://rp.example.com/member');
  });

  // A client without a usable URI is not told of the logout.
  it('should return undefined for a client without it, for a value that is not a string and for an empty string', () => {
    const notAString = { ...CLIENT, registrationMetadata: { frontchannel_logout_uri: [LOGOUT_URI] } };
    const empty = { ...CLIENT, frontchannelLogoutUri: '' };

    expect(frontchannelLogoutUriOf(CLIENT)).toBeUndefined();
    expect(frontchannelLogoutUriOf(notAString)).toBeUndefined();
    expect(frontchannelLogoutUriOf(empty)).toBeUndefined();
  });
});

describe('isOpenableFrontchannelLogoutUri', () => {
  // Front-Channel Logout 1.0 §2: https, or http where the OP allows it; a port, a path and a query are allowed.
  it('should allow an https and an http URI, with a port and a query', () => {
    expect(isOpenableFrontchannelLogoutUri(LOGOUT_URI)).toBe(true);
    expect(isOpenableFrontchannelLogoutUri('https://rp.example.com:8443/logout?tenant=a')).toBe(true);
    expect(isOpenableFrontchannelLogoutUri('http://localhost:3001/frontchannel_logout')).toBe(true);
  });

  // An iframe src of another scheme can run script on the origin of the OP, or open nothing of the RP.
  it.each([
    ['a relative URI', '/logout'],
    ['a javascript URI', 'javascript:alert(1)'],
    ['a data URI', 'data:text/html,<p>logout</p>'],
    ['another scheme', 'ftp://rp.example.com/logout'],
    ['an empty string', ''],
  ])('should refuse %s', (_name, uri) => {
    expect(isOpenableFrontchannelLogoutUri(uri)).toBe(false);
  });
});
