import { Hono } from 'hono';
import { raw } from 'hono/html';
import { describe, expect, it } from 'vitest';
import { providerDependencies } from '../../test-support/context.js';
import { staticKeyProvider } from '../../test-support/keys.js';
import { createProviderConfig } from '../config.js';
import type { AuthorizationResponseModeHandler } from '../endpoints/authorize/response-mode.js';
import type { AuthorizationResponseTypeHandler } from '../endpoints/authorize/response-type.js';
import type { LoginMethod } from '../endpoints/login/login-method.js';
import type { LoginMethodView } from '../endpoints/login/login-method-view.js';
import {
  applyContextOf,
  authorizationResponseExtrasOf,
  configOf,
  corsHeadersOf,
  defineFeature,
  discoveryOf,
  identifiesSessionsOf,
  loginMethodViewsOf,
  loginMethodsOf,
  responseModesOf,
  responseTypesOf,
  sessionEndedOf,
  routesOf,
  tokenGrantsOf,
  type Feature,
  type FeatureContextInput,
  type SessionAuthorizationResponseInput,
} from './feature.js';

const ISSUER = 'https://op.example.com';
const config = createProviderConfig({ issuer: ISSUER });

/** A context hook input with the dependencies of every provider on a new in-memory database. */
async function contextInput(): Promise<FeatureContextInput> {
  const { deps, stores } = await providerDependencies();
  return { deps, options: { signingKeyProvider: staticKeyProvider() }, stores };
}

function responseMode(name: string): AuthorizationResponseModeHandler {
  return {
    names: [name],
    restore: () => ({ name, respond: async (redirectUri) => ({ method: 'redirect', location: redirectUri }) }),
  };
}

function responseType(names: AuthorizationResponseTypeHandler['names']): AuthorizationResponseTypeHandler {
  return { names, respond: async () => ({ kind: 'server_error' }) };
}

function loginMethod(id: string): LoginMethod {
  return { id, describe: async () => undefined };
}

function loginMethodView(id: string): LoginMethodView {
  return { id, render: () => raw(`<button>${id}</button>`) };
}

describe('defineFeature', () => {
  it('should return the feature it is given', () => {
    const feature: Feature = { id: 'example' };

    expect(defineFeature(feature)).toBe(feature);
  });
});

describe('routesOf', () => {
  it('should list the routes of every feature in the order of the features', () => {
    const first = new Hono();
    const second = new Hono();
    const third = new Hono();
    const features = [
      defineFeature({
        id: 'one',
        routes: [
          { path: '/one', app: first, methods: ['GET'] },
          { path: '/one/more', app: second, methods: ['POST'] },
        ],
      }),
      defineFeature({ id: 'without-routes' }),
      defineFeature({ id: 'two', routes: [{ path: '/two', app: third, methods: ['POST'], cors: 'protected' }] }),
    ];

    expect(routesOf(features)).toEqual([
      { path: '/one', app: first, methods: ['GET'] },
      { path: '/one/more', app: second, methods: ['POST'] },
      { path: '/two', app: third, methods: ['POST'], cors: 'protected' },
    ]);
  });

  it('should return no routes when no feature serves one', () => {
    expect(routesOf([defineFeature({ id: 'a' }), defineFeature({ id: 'b' })])).toEqual([]);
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

    expect(merged).toEqual({
      grant_types_supported: ['authorization_code', 'refresh_token', 'urn:example:grant'],
    });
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

describe('applyContextOf', () => {
  it('should lay the values of the features over the dependencies in their order, a later feature reading and replacing earlier ones', async () => {
    const input = await contextInput();
    const fromA = async () => new Response('a');
    const fromB = async () => new Response('b');
    let seenByB: typeof fetch | undefined;
    const features = [
      defineFeature({ id: 'a', context: { outboundFetch: fromA, jwksProvider: () => ({ keys: [] }) } }),
      defineFeature({ id: 'without-context' }),
      defineFeature({
        id: 'b',
        context: ({ deps }) => {
          seenByB = deps.outboundFetch;
          return { outboundFetch: fromB };
        },
      }),
    ];

    const deps = await applyContextOf(features, input);

    expect(seenByB).toBe(fromA);
    expect(deps.outboundFetch).toBe(fromB);
    expect(deps.jwksProvider?.()).toEqual({ keys: [] });
  });

  it('should keep the dependencies no feature replaces, and leave the given dependencies as they are', async () => {
    const input = await contextInput();
    const replaced = async () => new Response('replaced');
    const features = [defineFeature({ id: 'a', context: { outboundFetch: replaced } })];

    const deps = await applyContextOf(features, input);

    expect(deps.config).toBe(input.deps.config);
    expect(deps.transactionStore).toBe(input.deps.transactionStore);
    expect(input.deps.outboundFetch).toBeUndefined();
  });

  it('should await a context hook that returns a promise', async () => {
    const input = await contextInput();
    const later = async () => new Response('later');
    const features = [defineFeature({ id: 'a', context: async () => ({ outboundFetch: later }) })];

    const deps = await applyContextOf(features, input);

    expect(deps.outboundFetch).toBe(later);
  });

  it('should pass the options and the stores to a context hook', async () => {
    const input = await contextInput();
    const seen: Partial<FeatureContextInput> = {};
    const features = [
      defineFeature({
        id: 'a',
        context: ({ options, stores }) => {
          seen.options = options;
          seen.stores = stores;
          return {};
        },
      }),
    ];

    await applyContextOf(features, input);

    expect(seen.options).toBe(input.options);
    expect(seen.stores).toBe(input.stores);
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

    expect(responseModesOf(features)).toEqual([queryJwt, formPostJwt]);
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

    expect(loginMethodsOf(features)).toEqual([google, passkey]);
  });
});

describe('loginMethodViewsOf', () => {
  it('should list the login method views of every feature in the order of the features', () => {
    const google = loginMethodView('google');
    const passkey = loginMethodView('passkey');
    const features = [
      defineFeature({ id: 'a', loginMethods: [loginMethod('google')], loginMethodViews: [google] }),
      defineFeature({ id: 'b' }),
      defineFeature({ id: 'c', loginMethodViews: [passkey] }),
    ];

    expect(loginMethodViewsOf(features)).toEqual([google, passkey]);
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

describe('identifiesSessionsOf', () => {
  // OIDC Front-Channel Logout 1.0 §3 / Back-Channel Logout 1.0 §2.1: an OP that passes sid puts it into its ID Tokens too.
  it('should be true when one of the features identifies the browser sessions', () => {
    const features = [
      defineFeature({ id: 'a' }),
      defineFeature({ id: 'b', session: { identifiesSessions: true } }),
    ];

    expect(identifiesSessionsOf(features)).toBe(true);
  });

  it('should be false when no feature identifies the browser sessions', () => {
    const features = [
      defineFeature({ id: 'a' }),
      defineFeature({ id: 'b', session: { identifiesSessions: false } }),
      defineFeature({ id: 'c', session: { ended: async () => ({}) } }),
    ];

    expect(identifiesSessionsOf(features)).toBe(false);
  });
});

describe('authorizationResponseExtrasOf', () => {
  const RESPONSE: SessionAuthorizationResponseInput = {
    clientId: 'rp-1',
    redirectUri: 'https://rp-1.example.com/callback',
    sessionId: 'session-1',
  };

  // OpenID Connect Session Management 1.0 §2: session_state is a parameter of the successful authentication response.
  it('should hand the response to every feature, layer the parameters and join the cookies in the order of the features', async () => {
    const seen: Array<{ id: string; input: SessionAuthorizationResponseInput }> = [];
    const features = [
      defineFeature({
        id: 'a',
        session: {
          authorizationResponse: async (input) => {
            seen.push({ id: 'a', input });
            return { parameters: { session_state: 'from-a', a: '1' }, cookies: ['a=1; Path=/'] };
          },
        },
      }),
      defineFeature({ id: 'without-session' }),
      defineFeature({ id: 'identifies-only', session: { identifiesSessions: true } }),
      defineFeature({
        id: 'b',
        session: {
          authorizationResponse: async (input) => {
            seen.push({ id: 'b', input });
            return { parameters: { session_state: 'from-b' }, cookies: ['b=2; Path=/'] };
          },
        },
      }),
      defineFeature({ id: 'c', session: { authorizationResponse: async () => ({}) } }),
    ];

    const extras = await authorizationResponseExtrasOf(features, RESPONSE);

    expect(extras).toEqual({ parameters: { session_state: 'from-b', a: '1' }, cookies: ['a=1; Path=/', 'b=2; Path=/'] });
    expect(seen).toEqual([
      { id: 'a', input: RESPONSE },
      { id: 'b', input: RESPONSE },
    ]);
  });

  it('should return no parameter and no cookie when no feature has an authorizationResponse hook', async () => {
    const extras = await authorizationResponseExtrasOf([defineFeature({ id: 'a' }), defineFeature({ id: 'b', session: {} })], RESPONSE);

    expect(extras).toEqual({ parameters: {}, cookies: [] });
  });

  it('should reject with the error an authorizationResponse hook throws', async () => {
    const features = [
      defineFeature({
        id: 'a',
        session: {
          authorizationResponse: async () => {
            throw new Error('no session state');
          },
        },
      }),
    ];

    await expect(authorizationResponseExtrasOf(features, RESPONSE)).rejects.toThrow('no session state');
  });
});

describe('sessionEndedOf', () => {
  const ENDED = { sessionId: 'session-1', sid: 'sid-1', subject: 'alice', clientIds: ['rp-1', 'rp-2'] };

  it('should hand the dependencies and the ended session to every feature, and join what they return in the order of the features', async () => {
    const { deps } = await providerDependencies();
    const seen: Array<{ id: string; deps: unknown; input: unknown }> = [];
    const features = [
      defineFeature({
        id: 'a',
        session: {
          ended: async (given, input) => {
            seen.push({ id: 'a', deps: given, input });
            return { cookies: ['a=; Max-Age=0'], frontchannelLogoutUris: ['https://rp-1.example.com/logout?sid=sid-1'] };
          },
        },
      }),
      defineFeature({ id: 'without-session' }),
      defineFeature({ id: 'identifies-only', session: { identifiesSessions: true } }),
      defineFeature({
        id: 'b',
        session: {
          ended: async (given, input) => {
            seen.push({ id: 'b', deps: given, input });
            return { cookies: ['b=; Max-Age=0'], frontchannelLogoutUris: ['https://rp-2.example.com/logout'] };
          },
        },
      }),
      defineFeature({ id: 'c', session: { ended: async () => ({}) } }),
    ];

    const ended = await sessionEndedOf(features, deps, ENDED);

    expect(ended).toEqual({
      cookies: ['a=; Max-Age=0', 'b=; Max-Age=0'],
      frontchannelLogoutUris: ['https://rp-1.example.com/logout?sid=sid-1', 'https://rp-2.example.com/logout'],
    });
    expect(seen).toEqual([
      { id: 'a', deps, input: ENDED },
      { id: 'b', deps, input: ENDED },
    ]);
  });

  it('should call a feature only after the one before it has finished', async () => {
    const { deps } = await providerDependencies();
    const order: string[] = [];
    const features = [
      defineFeature({
        id: 'slow',
        session: {
          ended: async () => {
            order.push('slow started');
            await new Promise((resolve) => setTimeout(resolve, 5));
            order.push('slow finished');
            return {};
          },
        },
      }),
      defineFeature({
        id: 'next',
        session: {
          ended: async () => {
            order.push('next started');
            return {};
          },
        },
      }),
    ];

    await sessionEndedOf(features, deps, ENDED);

    expect(order).toEqual(['slow started', 'slow finished', 'next started']);
  });

  it('should return no cookie and no URI when no feature has an ended hook', async () => {
    const { deps } = await providerDependencies();

    const ended = await sessionEndedOf([defineFeature({ id: 'a' }), defineFeature({ id: 'b', session: {} })], deps, ENDED);

    expect(ended).toEqual({ cookies: [], frontchannelLogoutUris: [] });
  });

  it('should reject with the error an ended hook throws', async () => {
    const { deps } = await providerDependencies();
    const features = [
      defineFeature({
        id: 'a',
        session: {
          ended: async () => {
            throw new Error('notification failed');
          },
        },
      }),
    ];

    await expect(sessionEndedOf(features, deps, ENDED)).rejects.toThrow('notification failed');
  });
});
