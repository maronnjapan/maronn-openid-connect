import { describe, expect, it } from 'vitest';
import { PUBLIC_CLIENT_AUTH_METHOD, acceptedClientAuthMethods, isPublicClientRejected } from './confidential-clients.js';

const METHODS = ['client_secret_basic', 'client_secret_post', 'private_key_jwt', 'none'] as const;

describe('PUBLIC_CLIENT_AUTH_METHOD', () => {
  // RFC 6749 §2.1 / OIDC Core 1.0 §9: a public client authenticates with none.
  it('should be none', () => {
    expect(PUBLIC_CLIENT_AUTH_METHOD).toBe('none');
  });
});

describe('acceptedClientAuthMethods', () => {
  // FAPI 2.0 Security Profile §5.3.2.1: "shall only support confidential clients".
  it('should leave none out when only confidential clients are supported', () => {
    expect(acceptedClientAuthMethods({ requireConfidentialClients: true }, METHODS)).toEqual([
      'client_secret_basic',
      'client_secret_post',
      'private_key_jwt',
    ]);
  });

  it('should give every method, as a copy, while the setting is off', () => {
    const accepted = acceptedClientAuthMethods({ requireConfidentialClients: false }, METHODS);

    expect(accepted).toEqual([...METHODS]);
    expect(accepted).not.toBe(METHODS);
  });
});

describe('isPublicClientRejected', () => {
  it.each([
    ['registered with none', { tokenEndpointAuthMethods: ['none'] }],
    ['whose clientType is public', { clientType: 'public' }],
  ])('should say a client %s is rejected when only confidential clients are supported', (_name, client) => {
    expect(isPublicClientRejected({ requireConfidentialClients: true }, client)).toBe(true);
  });

  it.each([
    ['registered with client_secret_basic', { tokenEndpointAuthMethods: ['client_secret_basic'] }],
    ['registered with private_key_jwt', { clientType: 'confidential', tokenEndpointAuthMethods: ['private_key_jwt'] }],
    ['that registered no method (client_secret_basic by default)', {}],
  ])('should say a client %s is not rejected', (_name, client) => {
    expect(isPublicClientRejected({ requireConfidentialClients: true }, client)).toBe(false);
  });

  it('should reject no client while the setting is off', () => {
    expect(isPublicClientRejected({ requireConfidentialClients: false }, { clientType: 'public', tokenEndpointAuthMethods: ['none'] })).toBe(false);
  });
});
