/**
 * The dependencies of the tests of the steps, and the request context of the
 * tests of the screens.
 *
 * providerDependencies() assembles the dependencies the way app.ts assembles
 * them for every request (createProviderDependencies()), on an in-memory
 * database of its own, so a step runs against the same stores, resolvers and
 * settings it has in the running provider. featureContextInput() is what the
 * context hook of the first feature reads, and testProvider() the options
 * both are assembled from, which the tests of setRequestContext() pass it.
 *
 * The steps take no request context; only the edge reads one. viewsContext()
 * is the context the screens of the edge render with: it carries the views,
 * as setRequestContext() puts them in.
 */
import { Context } from 'hono';
import type { SigningKey } from '@maronn-openid-connect/core';
import {
  createBaseProviderDependencies,
  createProviderDependencies,
  loadSigningKeys,
  type OidcProviderOptions,
} from '../oidc-provider/app.js';
import { createClientKeyResolver, createClientResolver } from '../oidc-provider/db/memory/clients.js';
import { createEmptyDatabase, type MemoryDatabase } from '../oidc-provider/db/memory/database.js';
import { createProviderStores } from '../oidc-provider/db/memory/stores.js';
import type { ProviderDependencies } from '../oidc-provider/dependencies.js';
import type { FeatureContextInput } from '../oidc-provider/features/feature.js';
import type { ProviderStores } from '../oidc-provider/store.js';
import { createViews, type Views } from '../oidc-provider/views.js';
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

/**
 * A Hono context of a request to the test issuer that carries the views of
 * the screens, as setRequestContext() puts them in: the views passed in over
 * the defaults.
 */
export function viewsContext(views: Partial<Views> = {}): Context {
  const c = new Context(requestTo('/'));
  c.set('views', createViews(views));
  return c;
}

/** What the tests set the provider up with: the database, its stores, the signing key and the options. */
export interface TestProvider {
  db: MemoryDatabase;
  stores: ProviderStores;
  signingKey: SigningKey;
  options: OidcProviderOptions;
}

/**
 * The options of the provider the tests run, over a new in-memory database
 * (or the one passed in): the test issuer, an RS256 key, and the stores and
 * client resolvers of the database, under the options passed in.
 */
export async function testProvider(
  input: { db?: MemoryDatabase; options?: Partial<OidcProviderOptions> } = {},
): Promise<TestProvider> {
  const db = input.db ?? createEmptyDatabase();
  const stores = createProviderStores(db);
  const signingKey = await rs256Key();
  const options: OidcProviderOptions = {
    signingKeyProvider: staticKeyProvider(signingKey),
    storage: stores,
    clientResolver: createClientResolver(db),
    clientKeyResolver: createClientKeyResolver(db),
    ...input.options,
    config: { issuer: TEST_ISSUER, ...input.options?.config },
  };
  return { db, stores, signingKey, options };
}

export interface ProviderDependenciesOfTest {
  deps: ProviderDependencies;
  db: MemoryDatabase;
  stores: ProviderStores;
  signingKey: SigningKey;
}

/**
 * The dependencies app.ts assembles for a request to the provider, with the
 * features of features/enabled.ts, on a new in-memory database (or the one
 * passed in).
 */
export async function providerDependencies(
  input: {
    db?: MemoryDatabase;
    options?: Partial<OidcProviderOptions>;
  } = {},
): Promise<ProviderDependenciesOfTest> {
  const { db, stores, signingKey, options } = await testProvider(input);
  const deps = await createProviderDependencies(options, await loadSigningKeys(options), undefined);
  return { deps, db, stores, signingKey };
}

/**
 * What app.ts passes to the context hook of the first feature: the
 * dependencies of every provider, before any feature adds its own, with the
 * options and the stores, on a new in-memory database (or the one passed in).
 */
export async function featureContextInput(
  input: {
    db?: MemoryDatabase;
    options?: Partial<OidcProviderOptions>;
  } = {},
): Promise<FeatureContextInput & { db: MemoryDatabase }> {
  const { db, stores, options } = await testProvider(input);
  const deps = await createBaseProviderDependencies(options, await loadSigningKeys(options), undefined);
  return { deps, options, stores, db };
}
