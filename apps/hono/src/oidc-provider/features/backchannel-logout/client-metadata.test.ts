import { describe, expect, it } from 'vitest';
import { backchannelLogoutUriOf, isAllowedBackchannelLogoutUri } from './client-metadata.js';

const CLIENT = { clientId: 'rp-client', redirectUris: ['https://rp.example.com/callback'] };
const LOGOUT_URI = 'https://rp.example.com/backchannel_logout';

describe('backchannelLogoutUriOf', () => {
  // Back-Channel Logout 1.0 §2.2: a client of the settings or the database registers it as backchannelLogoutUri.
  it('should return the backchannelLogoutUri of a registered client', () => {
    const client = { ...CLIENT, backchannelLogoutUri: LOGOUT_URI };

    expect(backchannelLogoutUriOf(client)).toBe(LOGOUT_URI);
  });

  // A client of POST /register keeps its metadata under the names of the wire (dynamic-client-registration).
  it('should return the backchannel_logout_uri of the registration metadata of a dynamically registered client', () => {
    const client = { ...CLIENT, registrationMetadata: { backchannel_logout_uri: LOGOUT_URI } };

    expect(backchannelLogoutUriOf(client)).toBe(LOGOUT_URI);
  });

  it('should prefer the member to the registration metadata when a client has both', () => {
    const client = {
      ...CLIENT,
      backchannelLogoutUri: 'https://rp.example.com/member',
      registrationMetadata: { backchannel_logout_uri: 'https://rp.example.com/metadata' },
    };

    expect(backchannelLogoutUriOf(client)).toBe('https://rp.example.com/member');
  });

  // A client without a usable URI is not told of the logout.
  it('should return undefined for a client without it, for a value that is not a string and for an empty string', () => {
    const notAString = { ...CLIENT, registrationMetadata: { backchannel_logout_uri: [LOGOUT_URI] } };
    const empty = { ...CLIENT, backchannelLogoutUri: '' };

    expect(backchannelLogoutUriOf(CLIENT)).toBeUndefined();
    expect(backchannelLogoutUriOf(notAString)).toBeUndefined();
    expect(backchannelLogoutUriOf(empty)).toBeUndefined();
  });
});

describe('isAllowedBackchannelLogoutUri', () => {
  // Back-Channel Logout 1.0 §2.2 (query allowed) under the rule of a client jwks_uri (RFC 8725 §3.10).
  it('should allow an https URL of a public host, with a port and a query', () => {
    expect(isAllowedBackchannelLogoutUri(LOGOUT_URI, false)).toBe(true);
    expect(isAllowedBackchannelLogoutUri('https://rp.example.com:8443/logout?tenant=a', false)).toBe(true);
  });

  // RFC 8725 §3.10: the OP must not be made to POST into its own network.
  it.each([
    ['http', 'http://rp.example.com/logout'],
    ['localhost', 'https://localhost/logout'],
    ['a name under localhost', 'https://rp.localhost/logout'],
    ['a loopback address', 'https://127.0.0.1/logout'],
    ['a private address', 'https://10.0.0.8/logout'],
    ['a link-local address (the metadata server of a cloud)', 'https://169.254.169.254/latest'],
    ['an IPv6 loopback address', 'https://[::1]/logout'],
  ])('should refuse %s', (_name, uri) => {
    expect(isAllowedBackchannelLogoutUri(uri, false)).toBe(false);
  });

  // Back-Channel Logout 1.0 §2.2: an absolute URI without a fragment; userinfo is never sent.
  it.each([
    ['a relative URI', '/logout'],
    ['a URI with a fragment', `${LOGOUT_URI}#frag`],
    ['a URI with an empty fragment', `${LOGOUT_URI}#`],
    ['a URI with userinfo', 'https://user:pass@rp.example.com/logout'],
    ['another scheme', 'ftp://rp.example.com/logout'],
  ])('should refuse %s even for development', (_name, uri) => {
    expect(isAllowedBackchannelLogoutUri(uri, false)).toBe(false);
    expect(isAllowedBackchannelLogoutUri(uri, true)).toBe(false);
  });

  // allowInsecureClientJwksUri: the switch of the jwks_uri fetches, for local development.
  it('should allow http, localhost and private addresses when insecure URIs are allowed', () => {
    expect(isAllowedBackchannelLogoutUri('http://localhost:3001/backchannel_logout', true)).toBe(true);
    expect(isAllowedBackchannelLogoutUri('http://10.0.0.8/logout', true)).toBe(true);
  });
});
