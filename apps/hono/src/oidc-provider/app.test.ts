import { raw } from 'hono/html';
import { describe, expect, it, vi } from 'vitest';
import { formPost, providerRequestTo, requestTo, routesServed, TEST_ISSUER } from '../test-support/context.js';
import { rs256Key, staticKeyProvider } from '../test-support/keys.js';
import { passkeyLogin, totpLogin, totpLoginView } from '../test-support/login-methods.js';
import { es256Key, providerApp } from '../test-support/screens.js';
import {
  createProvider,
  createProviderEdge,
  loginMethodsFor,
  loginMethodViewsFor,
  validateSigningKeySet,
  type OidcProviderAppOptions,
} from './app.js';
import { getClientKeyResolver } from './client-jwks-uri.js';
import { createClientResolver, registerClient } from './db/memory/clients.js';
import { createEmptyDatabase } from './db/memory/database.js';
import { createProviderStores } from './db/memory/stores.js';
import { toResponse } from './endpoints/handler.js';
import { passwordLogin } from './endpoints/login/password-login.js';
import { googleLoginMethod } from './features/google-login/login-method.js';
import { googleLoginMethodView } from './features/google-login/views.js';
import type { ProviderRequest } from './http.js';
import type { ScreenInput, ScreenRoute } from './pages/screen.js';
import type { Views } from './views.js';

const RP_ORIGIN = 'https://rp.example.com';

function preflight(path: string, origin: string): Request {
  return requestTo(path, {
    method: 'OPTIONS',
    headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
  });
}

/** The options every test here starts from. */
async function baseOptions(): Promise<OidcProviderAppOptions> {
  return { signingKeyProvider: staticKeyProvider(await rs256Key()), config: { issuer: TEST_ISSUER } };
}

/** What handle() of the provider hands to the handler of a route, and the answer. */
async function handled(options: Partial<OidcProviderAppOptions> = {}, request: ProviderRequest = providerRequestTo('/probe')) {
  const inputs: ScreenInput[] = [];
  const probe: ScreenRoute = {
    path: '/probe',
    handlers: {
      GET: (input) => {
        inputs.push(input);
        return toResponse({ status: 200, text: 'probed' });
      },
    },
  };
  const response = await createProvider({ ...(await baseOptions()), ...options }).handle(probe, request);
  return { input: inputs[0], response };
}

describe('createProvider', () => {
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

    it('should answer 405 with the methods of a path below another one of a feature', async () => {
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

    // RFC 8414 §3: a feature endpoint registered as public is readable from every origin, preflight included.
    it('should allow every origin on an endpoint a feature registered as public when corsOrigins is configured', async () => {
      const app = await providerApp(createEmptyDatabase(), { corsOrigins: [RP_ORIGIN] });

      const metadata = await app.request(
        requestTo('/.well-known/oauth-authorization-server', { headers: { Origin: 'https://other.example.com' } }),
      );
      const preflightResponse = await app.request(preflight('/.well-known/oauth-authorization-server', 'https://other.example.com'));

      expect(metadata.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(preflightResponse.status).toBe(204);
      expect(preflightResponse.headers.get('Access-Control-Allow-Origin')).toBe('*');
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

describe('createProviderEdge', () => {
  it('should read the request with the customSessionRequestInputOf passed in', () => {
    const customSessionRequestInputOf = (request: ProviderRequest) => ({ forwardedUser: request.headers['x-forwarded-user'] });
    const edge = createProviderEdge({ customSessionRequestInputOf });

    expect(edge.customSessionRequestInputOf(providerRequestTo('/authorize', { headers: { 'X-Forwarded-User': 'alice' } }))).toEqual({
      forwardedUser: 'alice',
    });
  });

  // An app that added no member to SessionRequestInput has nothing to take out of the request.
  it('should return an empty object for every request when no customSessionRequestInputOf is passed in', () => {
    const edge = createProviderEdge({});

    expect(edge.customSessionRequestInputOf(providerRequestTo('/authorize', { headers: { Cookie: 'session_id=1' } }))).toEqual({});
  });
});

describe('loginMethodsFor', () => {
  it('should offer the password and the login methods of the enabled features by default', () => {
    expect(loginMethodsFor({}).map(({ id }) => id)).toEqual(['password', 'google']);
  });

  it('should offer the methods of the option in place of the password, before those of the features', () => {
    const passkey = passkeyLogin([]);

    expect(loginMethodsFor({ loginMethods: [passkey] })).toEqual([passkey, googleLoginMethod]);
  });

  it('should reject an option that repeats the id of a method of a feature', () => {
    const anotherGoogle = { ...passkeyLogin([]), id: 'google' };

    expect(() => loginMethodsFor({ loginMethods: [passwordLogin, anotherGoogle] })).toThrow(
      'Two login methods have the id "google"',
    );
  });
});

describe('loginMethodViewsFor', () => {
  it('should list the views of the option before those of the enabled features, so an app can replace them', () => {
    const ownGoogleView = { ...totpLoginView, id: 'google' };

    expect(loginMethodViewsFor({})).toEqual([googleLoginMethodView]);
    expect(loginMethodViewsFor({ loginMethodViews: [totpLoginView, ownGoogleView] })).toEqual([
      totpLoginView,
      ownGoogleView,
      googleLoginMethodView,
    ]);
  });
});

describe('Provider.handle', () => {
  describe('What the handler of the route takes', () => {
    it('should hand the request and the dependencies of the provider to the handler', async () => {
      const request = providerRequestTo('/probe');
      const { input, response } = await handled({}, request);

      expect(response.body).toBe('probed');
      expect(input?.request).toBe(request);
      expect(input?.deps.config.issuer).toBe(TEST_ISSUER);
    });

    it('should hand over the edge that reads the request with the customSessionRequestInputOf option', async () => {
      const customSessionRequestInputOf = () => ({});
      const { input } = await handled({ customSessionRequestInputOf });

      expect(input?.edge.customSessionRequestInputOf).toBe(customSessionRequestInputOf);
    });

    it('should hand over the views, with the ones the views option replaced', async () => {
      const loginPage: Views['loginPage'] = () => raw('custom login');
      const { input } = await handled({ views: { loginPage } });

      expect(input?.views.loginPage).toBe(loginPage);
    });

    it('should hand over the views of the login methods and the policy the options add', async () => {
      const loginPolicy = () => ({ complete: true }) as const;
      const { input } = await handled({
        loginMethods: [passwordLogin, totpLogin({})],
        loginMethodViews: [totpLoginView],
        loginPolicy,
      });

      expect(input?.loginMethodViews).toContain(totpLoginView);
      expect(input?.deps.loginMethods.map(({ id }) => id)).toEqual(['password', 'totp', 'google']);
      expect(input?.deps.loginPolicy).toBe(loginPolicy);
    });

    // The steps take the dependencies as one object: a single dependency is not a value of the input.
    it('should hand over nothing else', async () => {
      const { input } = await handled();

      expect(Object.keys(input ?? {}).sort()).toEqual(['deps', 'edge', 'loginMethodViews', 'request', 'views']);
    });

    it('should answer 503 server_error without running the handler when the signing keys cannot be loaded', async () => {
      const { input, response } = await handled({
        signingKeyProvider: {
          getSigningKeys: async () => {
            throw new Error('KMS is unavailable');
          },
        },
      });

      expect(response.status).toBe(503);
      expect(JSON.parse(response.body!)).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
      expect(input).toBeUndefined();
    });
  });

  // A connection of the runtime (a binding of Cloudflare Workers, for one) comes with each request.
  describe('The storage option', () => {
    it('should call a storage function with the request and the env of the runtime', async () => {
      const stores = createProviderStores(createEmptyDatabase());
      const storage = vi.fn((_request: ProviderRequest) => stores);
      const request = { ...providerRequestTo('/probe'), env: { DB: 'binding' } };

      const { input } = await handled({ storage }, request);

      expect(storage.mock.calls).toEqual([[request]]);
      expect(input?.deps.transactionStore).toBe(stores.transactionStore);
    });

    it('should use the stores of the storage option when it is not a function', async () => {
      const stores = createProviderStores(createEmptyDatabase());

      const { input } = await handled({ storage: stores });

      expect(input?.deps.transactionStore).toBe(stores.transactionStore);
    });
  });

  // RFC 7591 §2: the ClientKeyResolver hands out the keys of a client's jwks_uri,
  // whether it is the one of db/ or one passed in.
  describe('ClientKeyResolver', () => {
    async function depsWithJwksUriClient(jwksUri: string, options: Partial<OidcProviderAppOptions> = {}) {
      const db = createEmptyDatabase();
      await registerClient(db, { clientId: 'rp-uri', redirectUris: ['https://rp.example.com/cb'], jwksUri });
      await registerClient(db, { clientId: 'rp-plain', redirectUris: ['https://rp.example.com/cb'] });
      const { input } = await handled({ clientResolver: createClientResolver(db), ...options });
      return input!.deps;
    }

    it('should fetch the jwks_uri of a client with outboundFetch when no ClientKeyResolver is passed in', async () => {
      const jwk = { kty: 'RSA', kid: 'rp-key', n: (await rs256Key()).publicJwk.n, e: 'AQAB' };
      const outboundFetch = vi.fn(
        async (_input: string | URL | Request, _init?: RequestInit) =>
          new Response(JSON.stringify({ keys: [jwk] }), { status: 200 }),
      );
      const deps = await depsWithJwksUriClient('https://default-resolver.example.com/jwks.json', { outboundFetch });

      const jwks = await getClientKeyResolver(deps).findClientKeys('rp-uri', 'request_object', { kid: 'rp-key' });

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
      const deps = await depsWithJwksUriClient('https://own-resolver.example.com/jwks.json', {
        clientKeyResolver,
        outboundFetch,
      });

      const jwks = await getClientKeyResolver(deps).findClientKeys('rp-uri', 'request_object', { kid: 'rp-key' });

      expect(jwks).toEqual({ keys: [{ ...jwk, use: 'sig', alg: 'RS256' }] });
      expect(outboundFetch.mock.calls.map(([input]) => input)).toEqual(['https://own-resolver.example.com/jwks.json']);
      expect(clientKeyResolver.findClientKeys).not.toHaveBeenCalled();
    });

    it('should ask the ClientKeyResolver passed in for a client without a jwks_uri', async () => {
      const clientKeyResolver = { findClientKeys: vi.fn(async () => ({ keys: [] })) };
      const outboundFetch = vi.fn(async () => new Response('{}', { status: 500 }));
      const deps = await depsWithJwksUriClient('https://own-resolver.example.com/jwks.json', {
        clientKeyResolver,
        outboundFetch,
      });

      expect(await getClientKeyResolver(deps).findClientKeys('rp-plain', 'request_object')).toEqual({ keys: [] });
      expect(clientKeyResolver.findClientKeys).toHaveBeenCalledWith('rp-plain', 'request_object', undefined);
      expect(outboundFetch).not.toHaveBeenCalled();
    });
  });
});

describe('Provider.routes', () => {
  // OAuth 2.1 §4.2: browser-based clients call the 'protected' endpoints with their own credentials.
  // OIDC Discovery 1.0 / RFC 8414 §3: the 'public' ones are documents every origin may read.
  it('should list the endpoints of every provider, then those of the enabled features in their order', async () => {
    const provider = createProvider(await baseOptions());

    expect(routesServed(provider.routes)).toEqual([
      { path: '/authorize', methods: ['GET', 'POST'] },
      { path: '/token', methods: ['POST'], cors: 'protected' },
      { path: '/userinfo', methods: ['GET', 'POST'], cors: 'protected' },
      { path: '/.well-known/jwks.json', methods: ['GET'], cors: 'public' },
      { path: '/.well-known/openid-configuration', methods: ['GET'], cors: 'public' },
      { path: '/login', methods: ['GET', 'POST'] },
      { path: '/consent', methods: ['GET', 'POST'] },
      { path: '/introspect', methods: ['POST'], cors: 'protected' },
      { path: '/revoke', methods: ['POST'], cors: 'protected' },
      { path: '/.well-known/oauth-authorization-server', methods: ['GET'], cors: 'public' },
      { path: '/par', methods: ['POST'], cors: 'protected' },
      { path: '/device_authorization', methods: ['POST'], cors: 'protected' },
      { path: '/device', methods: ['GET', 'POST'] },
      { path: '/device/login', methods: ['POST'] },
      { path: '/device/approve', methods: ['POST'] },
      { path: '/backchannel_authentication', methods: ['POST'], cors: 'protected' },
      { path: '/ciba', methods: ['GET'] },
      { path: '/ciba/login', methods: ['POST'] },
      { path: '/ciba/approve', methods: ['POST'] },
      { path: '/logout', methods: ['GET', 'POST'] },
      { path: '/logout/approve', methods: ['POST'] },
      { path: '/session/check', methods: ['GET'] },
      { path: '/session/check/origin', methods: ['GET'] },
      { path: '/register', methods: ['POST'], cors: 'protected' },
      { path: '/login/google', methods: ['POST'] },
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
