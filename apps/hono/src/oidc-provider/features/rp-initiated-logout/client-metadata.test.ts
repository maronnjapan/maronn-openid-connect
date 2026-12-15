import { describe, expect, it } from 'vitest';
import { postLogoutRedirectUrisOf } from './client-metadata.js';

const CLIENT = { clientId: 'rp-client', redirectUris: ['https://rp.example.com/callback'] };

describe('postLogoutRedirectUrisOf', () => {
  // RP-Initiated Logout 1.0 §3.1: a client of the settings or the database lists them as postLogoutRedirectUris.
  it('should return the postLogoutRedirectUris of a registered client', () => {
    const client = { ...CLIENT, postLogoutRedirectUris: ['https://rp.example.com/bye'] };

    expect(postLogoutRedirectUrisOf(client)).toEqual(['https://rp.example.com/bye']);
  });

  // A client of POST /register keeps its metadata under the names of the wire (dynamic-client-registration).
  it('should return the post_logout_redirect_uris of the registration metadata of a dynamically registered client', () => {
    const client = { ...CLIENT, registrationMetadata: { post_logout_redirect_uris: ['https://rp.example.com/bye'] } };

    expect(postLogoutRedirectUrisOf(client)).toEqual(['https://rp.example.com/bye']);
  });

  it('should prefer the member to the registration metadata when a client has both', () => {
    const client = {
      ...CLIENT,
      postLogoutRedirectUris: ['https://rp.example.com/member'],
      registrationMetadata: { post_logout_redirect_uris: ['https://rp.example.com/metadata'] },
    };

    expect(postLogoutRedirectUrisOf(client)).toEqual(['https://rp.example.com/member']);
  });

  // Fail-closed: a value of another shape registers no URI, so no logout of the client is redirected.
  it('should return no URI for a client without them, for a value that is not an array, and drop the elements that are not strings', () => {
    const notAnArray = { ...CLIENT, registrationMetadata: { post_logout_redirect_uris: 'https://rp.example.com/bye' } };
    const mixed = { ...CLIENT, registrationMetadata: { post_logout_redirect_uris: ['https://rp.example.com/bye', 1, null] } };

    expect(postLogoutRedirectUrisOf(CLIENT)).toEqual([]);
    expect(postLogoutRedirectUrisOf(notAnArray)).toEqual([]);
    expect(postLogoutRedirectUrisOf(mixed)).toEqual(['https://rp.example.com/bye']);
  });
});
