/**
 * The dependencies and the request contexts of the tests of the steps.
 *
 * providerDependencies() assembles the dependencies the way app.ts assembles
 * them for every request (createProviderDependencies()), on an in-memory
 * database of its own, so a step runs against the same stores, resolvers and
 * settings it has in the running provider. featureContextInput() is what the
 * context hook of the first feature reads.
 *
 * contextOf() is a bare Hono context with the given values set, and
 * providerContext() a context set up the way setRequestContext() sets one up,
 * for the steps that still read the request context.
 */
import { Context } from 'hono';
import type { SigningKey } from '@maronn-openid-connect/core';
import {
  createBaseProviderDependencies,
  createProviderDependencies,
  loadSigningKeys,
  setRequestContext,
  type OidcProviderOptions,
} from '../oidc-provider/app.js';
import { createClientKeyResolver, createClientResolver } from '../oidc-provider/db/memory/clients.js';
import { createEmptyDatabase, type MemoryDatabase } from '../oidc-provider/db/memory/database.js';
import { createProviderStores } from '../oidc-provider/db/memory/stores.js';
import type { ProviderDependencies } from '../oidc-provider/dependencies.js';
import type { FeatureContextInput } from '../oidc-provider/features/feature.js';
import type { ProviderStores } from '../oidc-provider/store.js';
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

/** A Hono context for the request, with the given values set. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function contextOf(request: Request = requestTo('/'), values: Record<string, unknown> = {}): any {
  const c = new Context(request);
  for (const [name, value] of Object.entries(values)) {
    c.set(name as never, value as never);
  }
  return c;
}

/** What the tests set the provider up with: the database, its stores and the signing key. */
interface TestProvider {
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
async function testProvider(input: { db?: MemoryDatabase; options?: Partial<OidcProviderOptions> }): Promise<TestProvider> {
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

export interface ProviderContext {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  c: any;
  db: MemoryDatabase;
  stores: ProviderStores;
  signingKey: SigningKey;
}

/**
 * A context set up as app.ts sets up a request to the provider, on a new
 * in-memory database (or the one passed in).
 */
export async function providerContext(
  input: {
    request?: Request;
    db?: MemoryDatabase;
    options?: Partial<OidcProviderOptions>;
  } = {},
): Promise<ProviderContext> {
  const { db, stores, signingKey, options } = await testProvider(input);
  const c = contextOf(input.request ?? requestTo('/'));
  const failure = await setRequestContext(c, options);
  if (failure) throw new Error(`setRequestContext failed with ${failure.status}`);
  return { c, db, stores, signingKey };
}
