import { Context } from 'hono';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { formPost, providerDependencies, requestTo, TEST_ISSUER, testProvider } from '../test-support/context.js';
import { rs256Key, staticKeyProvider } from '../test-support/keys.js';
import { es256Key, providerApp } from '../test-support/screens.js';
import {
  loadSigningKeys,
  providerEdgeOf,
  providerRoutes,
  setRequestContext,
  validateSigningKeySet,
  type CreateAppOptions,
  type CustomSessionRequestInputOption,
  type OidcProviderOptions,
} from './app.js';
import { getClientKeyResolver } from './client-jwks-uri.js';
import { createClientResolver, registerClient } from './db/memory/clients.js';
import { createEmptyDatabase } from './db/memory/database.js';
import { dependenciesOf, edgeOf } from './endpoints/handler.js';
import type { CustomSessionRequestInput } from './session.js';

const RP_ORIGIN = 'https://rp.example.com';

/**
 * A context of a request to the test issuer, set up by setRequestContext()
 * with the options of the tests under those passed in.
 */
async function setUpContext(options: Partial<OidcProviderOptions> = {}): Promise<Context> {
  const c = new Context(requestTo('/'));
  const failure = await setRequestContext(c, (await testProvider({ options })).options);
  if (failure) throw new Error(`setRequestContext failed with ${failure.status}`);
  return c;
}

function preflight(path: string, origin: string): Request {
  return requestTo(path, {
    method: 'OPTIONS',
    headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
  });
}

describe('createApp', () => {
  describe('Method enforcement', () => {
    // RFC 9110 §15.5.6: 405 carries the Allow header of the target resource.
    it('should answer 405 with Allow: POST for GET /token', async () => {
      const app = await providerApp(createEmptyDatabase());

      const response = await app.request(requestTo('/token'));

      expect(response.status).toBe(405);
      expect(response.headers.get('Allow')).toBe('POST');
    });

    it('should answer 405 with Allow: GET, POST for DELETE /login', async () => {
      const app = await providerApp(createEmptyDatabase());

      const response = await app.request(requestTo('/login', { method: 'DELETE' }));

      expect(response.status).toBe(405);
      expect(response.headers.get('Allow')).toBe('GET, POST');
    });

    it('should answer 405 with the methods of a subpath a feature registered', async () => {
      const app = await providerApp(createEmptyDatabase());

      const response = await app.request(requestTo('/logout/approve'));

      expect(response.status).toBe(405);
      expect(response.headers.get('Allow')).toBe('POST');
    });

    // RFC 9110 §9.1: HEAD is supported wherever GET is.
    it('should let HEAD through on an endpoint that allows GET', async () => {
      const app = await providerApp(createEmptyDatabase());

      const response = await app.request(requestTo('/.well-known/openid-configuration', { method: 'HEAD' }));

      expect(response.status).toBe(200);
      expect(await response.text()).toBe('');
    });

    it('should answer 404 for a path the provider does not serve', async () => {
      const app = await providerApp(createEmptyDatabase());

      expect((await app.request(requestTo('/unknown'))).status).toBe(404);
    });
  });

  // OAuth 2.1 §4.2: browser-based clients call the protected endpoints cross-origin.
  describe('CORS', () => {
    it('should answer the preflight of /token with the protected policy', async () => {
      const app = await providerApp(createEmptyDatabase());

      const response = await app.request(preflight('/token', RP_ORIGIN));

      expect(response.status).toBe(204);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(response.headers.get('Access-Control-Allow-Methods')).toBe('POST,GET,OPTIONS');
      // The dpop extension lets a browser send its DPoP proof (RFC 9449 §4.1), read the
      // challenges of a failure (RFC 9449 §7.1) and the nonce the server provides
      // (RFC 9449 §8), through the cors hook of features/feature.ts.
      expect(response.headers.get('Access-Control-Allow-Headers')).toBe('Authorization,Content-Type,DPoP');
      expect(response.headers.get('Access-Control-Expose-Headers')).toBe('WWW-Authenticate,DPoP-Nonce');
      expect(response.headers.get('Access-Control-Max-Age')).toBe('600');
    });

    // Access-Control-Expose-Headers takes effect on the actual response, where the
    // dpop extension lets a browser read the challenges of the failure, DPoP beside
    // Bearer (RFC 9449 §7.1 / §7.2).
    it('should let a browser read WWW-Authenticate on the 401 of a cross-origin /userinfo request', async () => {
      const app = await providerApp(createEmptyDatabase());

      const response = await app.request(requestTo('/userinfo', { headers: { Origin: RP_ORIGIN } }));

      expect(response.status).toBe(401);
      expect(response.headers.get('WWW-Authenticate')).toBe(
        'Bearer realm="UserInfo", DPoP algs="ES256 ES384 ES512 PS256 PS384 PS512 RS256 RS384 RS512 EdDSA"',
      );
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(response.headers.get('Access-Control-Expose-Headers')).toBe('WWW-Authenticate,DPoP-Nonce');
    });

    it('should allow only the configured corsOrigins on /userinfo', async () => {
      const app = await providerApp(createEmptyDatabase(), { corsOrigins: [RP_ORIGIN] });

      const allowed = await app.request(preflight('/userinfo', RP_ORIGIN));
      const refused = await app.request(preflight('/userinfo', 'https://evil.example.com'));

      expect(allowed.headers.get('Access-Control-Allow-Origin')).toBe(RP_ORIGIN);
      expect(refused.headers.get('Access-Control-Allow-Origin')).toBeNull();
    });

    it('should apply corsOrigins to an endpoint a feature registered as protected', async () => {
      const app = await providerApp(createEmptyDatabase(), { corsOrigins: [RP_ORIGIN] });

      const response = await app.request(preflight('/introspect', RP_ORIGIN));

      expect(response.status).toBe(204);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe(RP_ORIGIN);
    });

    // OIDC Discovery 1.0 / RFC 8414: the metadata documents are public.
    it('should keep Access-Control-Allow-Origin * on Discovery and JWKS when corsOrigins is configured', async () => {
      const app = await providerApp(createEmptyDatabase(), { corsOrigins: [RP_ORIGIN] });

      const discovery = await app.request(
        requestTo('/.well-known/openid-configuration', { headers: { Origin: 'https://other.example.com' } }),
      );
      const jwks = await app.request(
        requestTo('/.well-known/jwks.json', { headers: { Origin: 'https://other.example.com' } }),
      );

      expect(discovery.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(jwks.headers.get('Access-Control-Allow-Origin')).toBe('*');
    });

    it('should not answer a preflight on the login page', async () => {
      const app = await providerApp(createEmptyDatabase());

      const response = await app.request(preflight('/login', RP_ORIGIN));

      expect(response.status).toBe(405);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
    });
  });

  describe('Routes', () => {
    it('should serve the Discovery and JWKS documents on the configured issuer', async () => {
      const app = await providerApp(createEmptyDatabase());

      const discovery = await app.request(requestTo('/.well-known/openid-configuration'));
      const jwks = await app.request(requestTo('/.well-known/jwks.json'));

      expect(await discovery.json()).toMatchObject({ issuer: 'https://op.example.com' });
      expect(await jwks.json()).toMatchObject({ keys: [{ kid: 'test-rs256-key', alg: 'RS256' }] });
    });

    it('should mount the endpoints of the enabled features', async () => {
      const app = await providerApp(createEmptyDatabase());

      // RFC 7662 §2.1: the introspection endpoint requires client authentication.
      const introspection = await app.request(formPost('/introspect', { token: 'access-token' }));
      // RFC 8628 §3.3: the user_code entry form of the device flow.
      const device = await app.request(requestTo('/device'));

      expect(introspection.status).toBe(401);
      expect(await introspection.json()).toMatchObject({ error: 'invalid_client' });
      expect(device.status).toBe(200);
      expect(device.headers.get('Content-Type')).toBe('text/html; charset=UTF-8');
    });
  });

  describe('Signing keys', () => {
    it('should answer 503 server_error when the signing keys cannot be loaded', async () => {
      const app = await providerApp(createEmptyDatabase(), {
        signingKeyProvider: {
          async getSigningKeys() {
            throw new Error('secret store unavailable');
          },
        },
      });

      const response = await app.request(requestTo('/.well-known/jwks.json'));

      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({
        error: 'server_error',
        error_description: 'Failed to load signing key',
      });
    });
  });
});

describe('setRequestContext', () => {
  // The handlers take the dependencies with dependenciesOf(c); none of them is put under its own name.
  it('should put the dependencies of the request under provider, and none of them under its own name', async () => {
    const c = await setUpContext();
    const deps = c.get('provider');

    expect(deps.config.issuer).toBe(TEST_ISSUER);
    expect([c.get('config'), c.get('tokenClientResolver'), c.get('parStore')]).toEqual([undefined, undefined, undefined]);
  });

  it('should answer 503 server_error and put nothing into the context when the signing keys cannot be loaded', async () => {
    const c = new Context(requestTo('/'));

    const response = await setRequestContext(c, {
      signingKeyProvider: { getSigningKeys: async () => Promise.reject(new Error('unavailable')) },
      config: { issuer: TEST_ISSUER },
    });

    expect(response?.status).toBe(503);
    expect(await response?.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
    expect(c.get('provider')).toBeUndefined();
    expect(c.get('providerEdge')).toBeUndefined();
  });

  // edge.ts: the functions of the app that take the Request stay out of the dependencies the steps take.
  it('should put the edge under providerEdge, apart from the dependencies, with the customSessionRequestInputOf passed in', async () => {
    const customSessionRequestInputOf = vi.fn((_request: Request) => ({}));
    const c = await setUpContext({ customSessionRequestInputOf });

    expect(edgeOf(c)).toEqual({ customSessionRequestInputOf });
    expect(dependenciesOf(c)).not.toHaveProperty('customSessionRequestInputOf');
  });

  it('should put an edge that takes nothing out of the request when no customSessionRequestInputOf is passed', async () => {
    const c = await setUpContext();

    expect(edgeOf(c).customSessionRequestInputOf(requestTo('/authorize', { headers: { Cookie: 'session_id=sid-1' } }))).toEqual({});
  });

  // RFC 7591 §2: the ClientKeyResolver hands out the keys of a client's jwks_uri,
  // whether it is the one of db/ or one passed in.
  describe('ClientKeyResolver', () => {
    async function contextWithJwksUriClient(jwksUri: string, options: Record<string, unknown> = {}) {
      const db = createEmptyDatabase();
      await registerClient(db, { clientId: 'rp-uri', redirectUris: ['https://rp.example.com/cb'], jwksUri });
      await registerClient(db, { clientId: 'rp-plain', redirectUris: ['https://rp.example.com/cb'] });
      const c = new Context(requestTo('/'));
      await setRequestContext(c, {
        signingKeyProvider: staticKeyProvider(await rs256Key()),
        clientResolver: createClientResolver(db),
        config: { issuer: TEST_ISSUER },
        ...options,
      });
      return c;
    }

    it('should fetch the jwks_uri of a client with outboundFetch when no ClientKeyResolver is passed in', async () => {
      const jwk = { kty: 'RSA', kid: 'rp-key', n: (await rs256Key()).publicJwk.n, e: 'AQAB' };
      const outboundFetch = vi.fn(
        async (_input: string | URL | Request, _init?: RequestInit) =>
          new Response(JSON.stringify({ keys: [jwk] }), { status: 200 }),
      );
      const c = await contextWithJwksUriClient('https://default-resolver.example.com/jwks.json', { outboundFetch });

      const jwks = await getClientKeyResolver(dependenciesOf(c)).findClientKeys('rp-uri', 'request_object', { kid: 'rp-key' });

      expect(jwks).toEqual({ keys: [{ ...jwk, use: 'sig', alg: 'RS256' }] });
      expect(outboundFetch.mock.calls.map(([input]) => input)).toEqual(['https://default-resolver.example.com/jwks.json']);
    });

    // The jwksUri of RegisteredClient is honored whatever resolver holds the
    // other keys, as dynamic client registration wraps a resolver passed in too.
    it('should fetch the jwks_uri of a client with a ClientKeyResolver passed in too', async () => {
      const jwk = { kty: 'RSA', kid: 'rp-key', n: (await rs256Key()).publicJwk.n, e: 'AQAB' };
      const clientKeyResolver = { findClientKeys: vi.fn(async () => ({ keys: [] })) };
      const outboundFetch = vi.fn(
        async (_input: string | URL | Request, _init?: RequestInit) =>
          new Response(JSON.stringify({ keys: [jwk] }), { status: 200 }),
      );
      const c = await contextWithJwksUriClient('https://own-resolver.example.com/jwks.json', {
        clientKeyResolver,
        outboundFetch,
      });

      const jwks = await getClientKeyResolver(dependenciesOf(c)).findClientKeys('rp-uri', 'request_object', { kid: 'rp-key' });

      expect(jwks).toEqual({ keys: [{ ...jwk, use: 'sig', alg: 'RS256' }] });
      expect(outboundFetch.mock.calls.map(([input]) => input)).toEqual(['https://own-resolver.example.com/jwks.json']);
      expect(clientKeyResolver.findClientKeys).not.toHaveBeenCalled();
    });

    it('should ask the ClientKeyResolver passed in for a client without a jwks_uri', async () => {
      const clientKeyResolver = { findClientKeys: vi.fn(async () => ({ keys: [] })) };
      const outboundFetch = vi.fn(async () => new Response('{}', { status: 500 }));
      const c = await contextWithJwksUriClient('https://own-resolver.example.com/jwks.json', {
        clientKeyResolver,
        outboundFetch,
      });

      expect(await getClientKeyResolver(dependenciesOf(c)).findClientKeys('rp-plain', 'request_object')).toEqual({ keys: [] });
      expect(clientKeyResolver.findClientKeys).toHaveBeenCalledWith('rp-plain', 'request_object', undefined);
      expect(outboundFetch).not.toHaveBeenCalled();
    });
  });
});

describe('providerEdgeOf', () => {
  it('should return an edge whose function takes nothing out of the request when no customSessionRequestInputOf is passed', async () => {
    const edge = providerEdgeOf({ signingKeyProvider: staticKeyProvider(await rs256Key()) });

    expect(edge.customSessionRequestInputOf(requestTo('/authorize', { headers: { Cookie: 'session_id=sid-1' } }))).toEqual({});
  });

  it('should return an edge that holds the customSessionRequestInputOf passed in', async () => {
    const customSessionRequestInputOf = vi.fn((_request: Request) => ({}));

    const edge = providerEdgeOf({ signingKeyProvider: staticKeyProvider(await rs256Key()), customSessionRequestInputOf });

    expect(edge.customSessionRequestInputOf).toBe(customSessionRequestInputOf);
  });
});

// session.ts: a field added to SessionRequestInput besides cookie fails the type check of
// createApp() and applyOidc() until customSessionRequestInputOf takes it out of the request.
// expectTypeOf is checked by tsc (pnpm run typecheck), not when the test runs.
describe('CustomSessionRequestInputOption', () => {
  it('should leave customSessionRequestInputOf optional while SessionRequestInput has no field besides cookie', () => {
    expectTypeOf<CustomSessionRequestInputOption>().toBeUnknown();
    expectTypeOf<CustomSessionRequestInputOption<CustomSessionRequestInput>>().toBeUnknown();
    expectTypeOf<CreateAppOptions>().toEqualTypeOf<OidcProviderOptions>();
  });

  it('should require customSessionRequestInputOf once SessionRequestInput has a field besides cookie', () => {
    expectTypeOf<CustomSessionRequestInputOption<{ tenant: string }>>().toEqualTypeOf<
      Required<Pick<OidcProviderOptions, 'customSessionRequestInputOf'>>
    >();
  });
});

describe('loadSigningKeys', () => {
  it('should load the keys of each purpose, the general-purpose provider standing in for a purpose without one', async () => {
    const general = await rs256Key('general');
    const userinfo = await rs256Key('userinfo');

    const keys = await loadSigningKeys({
      signingKeyProvider: staticKeyProvider(general),
      userinfoSigningKeyProvider: staticKeyProvider(userinfo),
    });

    expect(keys).toEqual({ signingKeys: [general], idTokenSigningKeys: [general], userinfoSigningKeys: [userinfo] });
  });

  // OIDC Core 1.0 §15.1: the OP signs ID Tokens with RS256.
  it('should throw when the ID Token keys have no RS256 key', async () => {
    const es256 = await es256Key();

    await expect(
      loadSigningKeys({ signingKeyProvider: staticKeyProvider(await rs256Key()), idTokenSigningKeyProvider: staticKeyProvider(es256) }),
    ).rejects.toThrow();
  });
});

describe('createProviderDependencies', () => {
  it('should use the client resolvers passed in, wrapped by the features that add clients', async () => {
    const db = createEmptyDatabase();
    await registerClient(db, { clientId: 'rp-1', redirectUris: ['https://rp.example.com/cb'] });

    const { deps } = await providerDependencies({ db });

    expect(await deps.clientResolver.findClient('rp-1')).toEqual({ clientId: 'rp-1', redirectUris: ['https://rp.example.com/cb'] });
    expect(await deps.tokenClientResolver.findClient('rp-1')).toEqual({ clientId: 'rp-1', redirectUris: ['https://rp.example.com/cb'] });
  });

  it('should add the dependencies of the enabled features to those of every provider', async () => {
    const { deps, stores } = await providerDependencies({ options: { dpopNonceSecret: 'dpop-nonce-secret-for-the-unit-tests-0001' } });

    expect(deps.stores).toBe(stores);
    expect(deps.userStore).toBe(stores.userStore);
    expect(deps.dpopNonceSecret).toBe('dpop-nonce-secret-for-the-unit-tests-0001');
    expect(deps.revocationResolvers).toBeDefined();
  });
});

describe('providerRoutes', () => {
  it('should list the endpoints of every provider, then those of the enabled features in their order', () => {
    expect(providerRoutes().map((route) => route.path)).toEqual([
      '/authorize',
      '/token',
      '/userinfo',
      '/.well-known/jwks.json',
      '/.well-known/openid-configuration',
      '/login',
      '/consent',
      '/introspect',
      '/revoke',
      '/par',
      '/device_authorization',
      '/device',
      '/backchannel_authentication',
      '/ciba',
      '/logout',
      '/register',
      '/login/google',
    ]);
  });

  // OAuth 2.1 §4.2: the endpoints browser-based clients call with their own credentials.
  it('should mark the token, UserInfo and client-facing feature endpoints as protected for CORS', () => {
    expect(providerRoutes().filter((route) => route.cors === 'protected').map((route) => route.path)).toEqual([
      '/token',
      '/userinfo',
      '/introspect',
      '/revoke',
      '/par',
      '/device_authorization',
      '/backchannel_authentication',
      '/register',
    ]);
  });
});

describe('validateSigningKeySet', () => {
  it('should accept a set with an RS256 key when RS256 is required', async () => {
    const key = await rs256Key();

    expect(() => validateSigningKeySet([key], true)).not.toThrow();
  });

  it('should reject an empty key set', () => {
    expect(() => validateSigningKeySet([])).toThrow('Signing key set must contain at least one key');
  });

  // OIDC Core 1.0 §15.1: the ID Token key set must contain an RS256 key.
  it('should reject a set without an RS256 key when RS256 is required', async () => {
    const key = await es256Key();

    expect(() => validateSigningKeySet([key], true)).toThrow(
      'OIDC Core 1.0 §15.1 violation: at least one RS256 (RSASSA-PKCS1-v1_5 with SHA-256) key is required',
    );
  });
});
