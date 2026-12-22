/**
 * The dependencies and the apps the tests run with.
 *
 * providerDependencies() builds the dependencies of the provider the way
 * app.ts builds them for every request (createProviderDependencies()), on an
 * in-memory database of its own, so a step runs against the same stores,
 * resolvers and settings it has in the running provider. A test of a step
 * passes it those dependencies and the values of the request directly.
 *
 * createTestApp() is a Hono app with the whole provider on it, and
 * mountRoutes() one with only the routes a test names. Both answer a request
 * with app.request(), which a measured run records (record-exchanges.ts).
 */
import { Hono } from 'hono';
import type { SigningKey } from '../oidc-provider/core/index.js';
import {
  createProviderDependencies,
  createProviderEdge,
  loadSigningKeys,
  type OidcProviderAppOptions,
  type OidcProviderOptions,
} from '../oidc-provider/app.js';
import { createClientKeyResolver, createClientResolver } from '../oidc-provider/db/memory/clients.js';
import { createEmptyDatabase, type MemoryDatabase } from '../oidc-provider/db/memory/database.js';
import { createProviderStores } from '../oidc-provider/db/memory/stores.js';
import type { ProviderDependencies } from '../oidc-provider/dependencies.js';
import { serveRoute } from '../oidc-provider/endpoints/serve.js';
import { applyOidc } from '../oidc-provider/hono.js';
import type { ScreenRoute } from '../oidc-provider/pages/screen.js';
import type { ProviderStores } from '../oidc-provider/store.js';
import { createViews } from '../oidc-provider/views.js';
import { rs256Key, staticKeyProvider } from './keys.js';

/** The issuer of the provider the tests run. */
export const TEST_ISSUER = 'https://op.example.com';

/** A request to the test issuer. */
export function requestTo(path: string, init?: RequestInit): Request {
  return new Request(new URL(path, TEST_ISSUER), init);
}

/** A form POST to the test issuer. */
export function formPost(path: string, fields: Record<string, string>, headers: Record<string, string> = {}): Request {
  return requestTo(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
    body: new URLSearchParams(fields).toString(),
  });
}

export interface ProviderTestDependencies {
  /** The dependencies of the provider, as a handler hands them to its steps. */
  deps: ProviderDependencies;
  db: MemoryDatabase;
  stores: ProviderStores;
  signingKey: SigningKey;
}

/**
 * The dependencies of the provider as app.ts builds them for a request, on a
 * new in-memory database (or the one passed in). The stores, the clients and
 * the client keys are those of that database unless the options replace them
 * (a `storage` option that is a function is not called: there is no request).
 */
export async function providerDependencies(
  input: {
    db?: MemoryDatabase;
    options?: Partial<OidcProviderOptions>;
  } = {},
): Promise<ProviderTestDependencies> {
  const db = input.db ?? createEmptyDatabase();
  const storage = input.options?.storage;
  const stores = typeof storage === 'object' ? storage : createProviderStores(db);
  const signingKey = await rs256Key();
  const options: OidcProviderOptions = {
    signingKeyProvider: staticKeyProvider(signingKey),
    ...input.options,
    config: { issuer: TEST_ISSUER, ...input.options?.config },
  };
  const deps = await createProviderDependencies(options, {
    ...(await loadSigningKeys(options)),
    stores,
    clientResolver: options.clientResolver ?? createClientResolver(db),
    clientKeyResolver: options.clientKeyResolver ?? createClientKeyResolver(db),
  });
  return { deps, db, stores, signingKey };
}

/** A Hono app with nothing but the provider on it (applyOidc()). */
export function createTestApp(options: OidcProviderAppOptions): Hono {
  const app = new Hono();
  applyOidc(app, options);
  return app;
}

/**
 * A Hono app that serves the routes alone, on db, with values put over the
 * dependencies of every request (a store of the test's own, for one).
 */
export function mountRoutes(
  routes: readonly ScreenRoute[],
  input: { db: MemoryDatabase; values?: Record<string, unknown>; options?: Partial<OidcProviderOptions> },
): Hono {
  const app = new Hono();
  for (const route of routes) {
    app.all(route.path, (c) =>
      serveRoute(route, c.req.raw, {
        corsOrigins: '*',
        inputOf: async () => {
          const { deps } = await providerDependencies(input);
          return {
            request: c.req.raw,
            deps: { ...deps, ...input.values },
            edge: createProviderEdge(input.options ?? {}),
            views: createViews(input.options?.views),
          };
        },
      }),
    );
  }
  return app;
}

/** What routes serve: the path, the HTTP methods and the CORS policy of each. */
export function routesServed(routes: readonly ScreenRoute[] = []): Array<{ path: string; methods: string[]; cors?: string }> {
  return routes.map(({ path, handlers, cors }) => ({ path, methods: Object.keys(handlers), ...(cors ? { cors } : {}) }));
}
