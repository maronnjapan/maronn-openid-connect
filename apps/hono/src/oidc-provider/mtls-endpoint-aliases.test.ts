import { describe, expect, it } from 'vitest';
import { mtlsEndpointAliasOf, publishedMtlsEndpointAliases } from './mtls-endpoint-aliases.js';

const ALIASES = {
  token_endpoint: 'https://mtls.op.example.com/token',
  pushed_authorization_request_endpoint: 'https://mtls.op.example.com/par',
};

describe('publishedMtlsEndpointAliases', () => {
  it('should give the aliases of the endpoints a client calls directly', () => {
    expect(publishedMtlsEndpointAliases({ mtlsEndpointAliases: ALIASES })).toEqual(ALIASES);
  });

  it('should give nothing when the settings name no alias', () => {
    expect(publishedMtlsEndpointAliases({ mtlsEndpointAliases: {} })).toEqual({});
  });

  // RFC 8705 §5: parameters that do not define endpoints a client makes a direct request to have no meaning.
  it.each([
    ['the authorization endpoint', 'authorization_endpoint'],
    ['the end session endpoint', 'end_session_endpoint'],
    ['the JWK Set', 'jwks_uri'],
    ['the issuer', 'issuer'],
  ])('should leave out an alias of %s', (_name, member) => {
    const aliases = publishedMtlsEndpointAliases({ mtlsEndpointAliases: { ...ALIASES, [member]: 'https://mtls.op.example.com/other' } });

    expect(aliases).toEqual(ALIASES);
  });

  it.each([
    ['an empty string', ''],
    ['not a string', 1 as unknown as string],
  ])('should leave out an alias that is %s', (_name, value) => {
    const aliases = publishedMtlsEndpointAliases({ mtlsEndpointAliases: { ...ALIASES, userinfo_endpoint: value } });

    expect(aliases).toEqual(ALIASES);
  });
});

describe('mtlsEndpointAliasOf', () => {
  it.each([
    ['/token', 'https://mtls.op.example.com/token'],
    ['/par', 'https://mtls.op.example.com/par'],
  ])('should give the alias of the endpoint at %s', (path, alias) => {
    expect(mtlsEndpointAliasOf({ mtlsEndpointAliases: ALIASES }, path)).toBe(alias);
  });

  it.each([
    ['an endpoint without an alias', '/userinfo'],
    ['the authorization endpoint', '/authorize'],
    ['a path of no endpoint', '/unknown'],
  ])('should give nothing for %s', (_name, path) => {
    const aliases = { ...ALIASES, authorization_endpoint: 'https://mtls.op.example.com/authorize' };

    expect(mtlsEndpointAliasOf({ mtlsEndpointAliases: aliases }, path)).toBeUndefined();
  });
});
