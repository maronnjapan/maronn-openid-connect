import { describe, expect, it } from 'vitest';
import { featureContextInput } from '../../../test-support/dependencies';
import type { AuthorizationResponseModeHandler } from '../endpoints/authorize/response-mode';
import type { AuthorizationResponseTypeHandler } from '../endpoints/authorize/response-type';
import { createProviderConfig } from '../config';
import {
  applyContextOf,
  configOf,
  corsHeadersOf,
  defineFeature,
  discoveryOf,
  loginMethodsOf,
  responseModesOf,
  responseTypesOf,
  supportedResponseTypesOf,
  tokenGrantsOf,
  type Feature,
  type FeatureLoginMethod,
} from './feature';
import { features as enabledFeatures } from './enabled';

const ISSUER = 'https://op.example.com';
const config = createProviderConfig({ issuer: ISSUER });

function responseMode(name: string): AuthorizationResponseModeHandler {
  return {
    names: [name],
    restore: () => ({ name, respond: async (redirectUri) => ({ method: 'redirect', location: redirectUri }) }),
  };
}

function responseType(names: AuthorizationResponseTypeHandler['names']): AuthorizationResponseTypeHandler {
  return { names, respond: async () => ({ kind: 'server_error' }) };
}

function loginMethod(id: string): FeatureLoginMethod {
  return { id, describe: async () => undefined, render: () => null };
}

describe('defineFeature', () => {
  it('should return the feature it is given', () => {
    const feature: Feature = { id: 'example' };

    expect(defineFeature(feature)).toBe(feature);
  });
});

// OIDC Discovery 1.0 §3: the features add members to the provider metadata.
describe('discoveryOf', () => {
  it('should merge an array member into the advertised array, each value once in order', () => {
    const features = [
      defineFeature({ id: 'a', discovery: () => ({ grant_types_supported: ['refresh_token', 'authorization_code'] }) }),
      defineFeature({ id: 'b', discovery: () => ({ grant_types_supported: ['urn:example:grant', 'refresh_token'] }) }),
    ];

    const merged = discoveryOf(features, { grant_types_supported: ['authorization_code'] }, ISSUER, config);

    expect(merged).toEqual({ grant_types_supported: ['authorization_code', 'refresh_token', 'urn:example:grant'] });
  });

  it('should replace a scalar member, the later feature winning', () => {
    const features = [
      defineFeature({ id: 'a', discovery: () => ({ request_parameter_supported: true }) }),
      defineFeature({ id: 'b', discovery: () => ({ request_parameter_supported: 'yes' }) }),
    ];

    const merged = discoveryOf(features, { issuer: ISSUER, request_parameter_supported: false }, ISSUER, config);

    expect(merged).toEqual({ issuer: ISSUER, request_parameter_supported: 'yes' });
  });

  it('should replace an array member with a value that is not an array, and a scalar with an array', () => {
    const features = [
      defineFeature({ id: 'a', discovery: () => ({ scopes_supported: 'openid', claims_supported: ['sub'] }) }),
    ];

    const merged = discoveryOf(features, { scopes_supported: ['openid', 'profile'], claims_supported: 'none' }, ISSUER, config);

    expect(merged).toEqual({ scopes_supported: 'openid', claims_supported: ['sub'] });
  });

  it('should add the members of the features after the advertised ones, in the order of the features', () => {
    const features = [
      defineFeature({ id: 'a', discovery: () => ({ pushed_authorization_request_endpoint: `${ISSUER}/par` }) }),
      defineFeature({ id: 'without-discovery' }),
      defineFeature({ id: 'b', discovery: () => ({ registration_endpoint: `${ISSUER}/register` }) }),
    ];

    const merged = discoveryOf(features, { issuer: ISSUER }, ISSUER, config);

    expect(Object.entries(merged)).toEqual([
      ['issuer', ISSUER],
      ['pushed_authorization_request_endpoint', 'https://op.example.com/par'],
      ['registration_endpoint', 'https://op.example.com/register'],
    ]);
  });

  it('should pass the issuer and the settings to the discovery hook of a feature', () => {
    const features = [
      defineFeature({
        id: 'a',
        discovery: (issuer, settings) => ({
          registration_endpoint: `${issuer}/register`,
          example_lifetime: settings.accessTokenExpiresIn,
        }),
      }),
    ];

    expect(discoveryOf(features, {}, ISSUER, config)).toEqual({
      registration_endpoint: 'https://op.example.com/register',
      example_lifetime: 3600,
    });
  });

  it('should leave the metadata it is given unchanged', () => {
    const metadata = { grant_types_supported: ['authorization_code'] };
    const features = [defineFeature({ id: 'a', discovery: () => ({ grant_types_supported: ['refresh_token'] }) })];

    discoveryOf(features, metadata, ISSUER, config);

    expect(metadata).toEqual({ grant_types_supported: ['authorization_code'] });
  });
});

describe('configOf', () => {
  it('should merge the defaults of the features, a later feature replacing an earlier one', () => {
    const features = [
      defineFeature({ id: 'a', config: { accessTokenFormat: 'opaque', authorizationCodeTtl: 60 } }),
      defineFeature({ id: 'without-config' }),
      defineFeature({ id: 'b', config: { accessTokenFormat: 'jwt' } }),
    ];

    expect(configOf(features)).toEqual({ accessTokenFormat: 'jwt', authorizationCodeTtl: 60 });
  });

  it('should return no defaults when no feature has any', () => {
    expect(configOf([defineFeature({ id: 'a' })])).toEqual({});
  });
});

describe('applyContextOf', () => {
  it('should add the dependencies of the features in their order, a later feature reading and replacing earlier ones', async () => {
    const input = await featureContextInput();
    const fetchOfA = (async () => new Response('a')) as typeof fetch;
    const fetchOfB = (async () => new Response('b')) as typeof fetch;
    const keysOfA = { keys: [] };
    const seen: { outboundFetch?: typeof fetch } = {};
    const features = [
      defineFeature({ id: 'a', context: { outboundFetch: fetchOfA, jwksProvider: () => keysOfA } }),
      defineFeature({ id: 'without-context' }),
      defineFeature({
        id: 'b',
        context: ({ deps }) => {
          seen.outboundFetch = deps.outboundFetch;
          return { outboundFetch: fetchOfB };
        },
      }),
    ];

    const deps = applyContextOf(features, input);

    expect(seen.outboundFetch).toBe(fetchOfA);
    expect(deps.outboundFetch).toBe(fetchOfB);
    expect(deps.jwksProvider?.()).toBe(keysOfA);
    expect(deps.config).toBe(input.deps.config);
  });

  it('should return the dependencies it is given when no feature has a context hook', async () => {
    const input = await featureContextInput();

    const deps = applyContextOf([defineFeature({ id: 'a' })], input);

    expect(deps).toEqual(input.deps);
  });

  it('should leave the dependencies it is given unchanged', async () => {
    const input = await featureContextInput();
    const outboundFetch = input.deps.outboundFetch;
    const features = [defineFeature({ id: 'a', context: { outboundFetch: (async () => new Response()) as typeof fetch } })];

    const deps = applyContextOf(features, input);

    expect(deps).not.toBe(input.deps);
    expect(input.deps.outboundFetch).toBe(outboundFetch);
  });
});

describe('tokenGrantsOf', () => {
  it('should list each grant_type once, in the order the features name them', () => {
    const features = [
      defineFeature({ id: 'exchange', token: { grants: ['urn:ietf:params:oauth:grant-type:token-exchange'] } }),
      defineFeature({ id: 'without-grants' }),
      defineFeature({
        id: 'assertion',
        token: {
          grants: ['urn:ietf:params:oauth:grant-type:token-exchange', 'urn:ietf:params:oauth:grant-type:jwt-bearer'],
        },
      }),
    ];

    expect(tokenGrantsOf(features)).toEqual([
      'urn:ietf:params:oauth:grant-type:token-exchange',
      'urn:ietf:params:oauth:grant-type:jwt-bearer',
    ]);
  });

  it('should return no grant_type when no feature answers one', () => {
    expect(tokenGrantsOf([defineFeature({ id: 'a' }), defineFeature({ id: 'b', token: {} })])).toEqual([]);
  });
});

describe('responseModesOf', () => {
  it('should list the response modes of every feature in the order of the features', () => {
    const queryJwt = responseMode('query.jwt');
    const formPostJwt = responseMode('form_post.jwt');
    const features = [
      defineFeature({ id: 'a', authorize: { responseModes: [queryJwt] } }),
      defineFeature({ id: 'b' }),
      defineFeature({ id: 'c', authorize: { responseModes: [formPostJwt] } }),
    ];

    const modes = responseModesOf(features);

    expect(modes).toHaveLength(2);
    expect(modes[0]).toBe(queryJwt);
    expect(modes[1]).toBe(formPostJwt);
  });

  it('should return no response mode when no feature answers in one', () => {
    expect(responseModesOf([defineFeature({ id: 'a' }), defineFeature({ id: 'b', authorize: {} })])).toEqual([]);
  });
});

describe('responseTypesOf', () => {
  it('should list the response types of every feature in the order of the features', () => {
    const idToken = responseType(['id_token']);
    const idTokenToken = responseType(['id_token token']);
    const features = [
      defineFeature({ id: 'a', authorize: { responseTypes: [idToken] } }),
      defineFeature({ id: 'b', authorize: { responseModes: [responseMode('fragment')] } }),
      defineFeature({ id: 'c', authorize: { responseTypes: [idTokenToken] } }),
    ];

    expect(responseTypesOf(features)).toEqual([idToken, idTokenToken]);
  });

  it('should return no response type when no feature answers one', () => {
    expect(responseTypesOf([defineFeature({ id: 'a' }), defineFeature({ id: 'b', authorize: {} })])).toEqual([]);
  });
});

describe('supportedResponseTypesOf', () => {
  // OIDC Core 1.0 §3: code, which every provider answers, then the response types of the features.
  it('should list code, then each response type of the features once, in the order of the features', () => {
    const features = [
      defineFeature({ id: 'a', authorize: { responseTypes: [responseType(['id_token', 'id_token token'])] } }),
      defineFeature({ id: 'b' }),
      defineFeature({ id: 'c', authorize: { responseTypes: [responseType(['code id_token', 'id_token'])] } }),
    ];

    expect(supportedResponseTypesOf(features)).toEqual(['code', 'id_token', 'id_token token', 'code id_token']);
  });

  it('should list code alone when no feature answers another response type', () => {
    expect(supportedResponseTypesOf([defineFeature({ id: 'a' })])).toEqual(['code']);
  });

  // OIDC Discovery 1.0 §3: the response types this provider advertises.
  it('should list code and the response types of the Implicit Flow and of the Hybrid Flow for the enabled features', () => {
    expect(supportedResponseTypesOf(enabledFeatures)).toEqual([
      'code',
      'id_token',
      'id_token token',
      'code id_token',
      'code token',
      'code id_token token',
    ]);
  });
});

describe('loginMethodsOf', () => {
  it('should list the login methods of every feature in the order of the features', () => {
    const google = loginMethod('google');
    const passkey = loginMethod('passkey');
    const features = [
      defineFeature({ id: 'a', loginMethods: [google] }),
      defineFeature({ id: 'b' }),
      defineFeature({ id: 'c', loginMethods: [passkey] }),
    ];

    const methods = loginMethodsOf(features);

    expect(methods).toHaveLength(2);
    expect(methods[0]).toBe(google);
    expect(methods[1]).toBe(passkey);
  });

  it('should return no login method when no feature offers one', () => {
    expect(loginMethodsOf([defineFeature({ id: 'a' })])).toEqual([]);
  });
});

describe('corsHeadersOf', () => {
  it('should list the CORS headers of the features once each, in the order of the features', () => {
    const features: Feature[] = [
      defineFeature({ id: 'a', cors: { allowHeaders: ['X-Proof'], exposeHeaders: ['WWW-Authenticate'] } }),
      defineFeature({ id: 'b' }),
      defineFeature({ id: 'c', cors: { allowHeaders: ['X-Proof', 'X-Other'] } }),
    ];

    expect(corsHeadersOf(features)).toEqual({ allowHeaders: ['X-Proof', 'X-Other'], exposeHeaders: ['WWW-Authenticate'] });
  });

  // The protected endpoints then keep the provider's own headers only.
  it('should return no header when no feature names one', () => {
    expect(corsHeadersOf([defineFeature({ id: 'a' }), defineFeature({ id: 'b', cors: {} })])).toEqual({
      allowHeaders: [],
      exposeHeaders: [],
    });
  });
});
