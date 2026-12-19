/**
 * core の `client-auth-steps.test.ts` から、`./client-auth.ts` に写した関数のテストを写した。
 *
 * core のこれらのテストを直したときは、ここも同じように直すかを確かめる。
 */
import { describe, it, expect } from 'vitest';
import { selectRegisteredClientAuthMethods, isPublicTokenClient } from './client-auth.js';

describe('selectRegisteredClientAuthMethods', () => {
  // OIDC Core 1.0 §9 / RFC 7591 §2: the default is client_secret_basic
  it('should default to client_secret_basic when no method is registered', () => {
    expect(selectRegisteredClientAuthMethods({})).toEqual(['client_secret_basic']);
  });

  it('should return the registered methods', () => {
    expect(
      selectRegisteredClientAuthMethods({ tokenEndpointAuthMethods: ['client_secret_basic', 'client_secret_post'] }),
    ).toEqual(['client_secret_basic', 'client_secret_post']);
  });

  it('should return none for a public client', () => {
    expect(selectRegisteredClientAuthMethods({ tokenEndpointAuthMethods: ['none'] })).toEqual(['none']);
  });

  // An empty list registers no method, so no request can authenticate.
  it('should return no method for an empty list', () => {
    expect(selectRegisteredClientAuthMethods({ tokenEndpointAuthMethods: [] })).toEqual([]);
  });

  // RFC 6749 §2.1: none makes the client public, so it cannot sit next to a
  // method that authenticates.
  it('should reject none listed together with another method', () => {
    expect(() =>
      selectRegisteredClientAuthMethods({ tokenEndpointAuthMethods: ['none', 'client_secret_post'] }),
    ).toThrow(new Error('tokenEndpointAuthMethods must not list none together with another method'));
  });
});

describe('isPublicTokenClient', () => {
  // OAuth 2.1 §2.4 / RFC 7591 §2: token_endpoint_auth_method none is a public client.
  it('should treat a client registered with none as public', () => {
    expect(isPublicTokenClient({ tokenEndpointAuthMethods: ['none'] })).toBe(true);
  });

  it('should treat a client without registered methods as confidential', () => {
    expect(isPublicTokenClient({})).toBe(false);
  });

  it('should treat a client registered with secret methods as confidential', () => {
    expect(
      isPublicTokenClient({ tokenEndpointAuthMethods: ['client_secret_basic', 'client_secret_post'] }),
    ).toBe(false);
  });
});
