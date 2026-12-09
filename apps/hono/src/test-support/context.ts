/**
 * The dependencies and request contexts the tests of the steps run with.
 *
 * providerDependencies() builds the dependencies of the provider the way
 * app.ts builds them for every request (createProviderDependencies()), on an
 * in-memory database of its own, so a step runs against the same stores,
 * resolvers and settings it has in the running provider. A test of a step
 * passes it those dependencies and the values of the request directly.
 *
 * contextOf() and providerContext() are for the code that still reads the
 * request context: a bare Hono context with the given values set, and one set
 * up as setRequestContext() sets up a request.
 */
import { Context } from 'hono';
import type { SigningKey } from '@maronn-openid-connect/core';
import {
  createProviderDependencies,
  loadSigningKeys,
  setRequestContext,
  type OidcProviderOptions,
} from '../oidc-provider/app.js';
import { createClientKeyResolver, createClientResolver } from '../oidc-provider/db/memory/clients.js';
import { createEmptyDatabase, type MemoryDatabase } from '../oidc-provider/db/memory/database.js';
import { createProviderStores } from '../oidc-provider/db/memory/stores.js';
import type { ProviderDependencies } from '../oidc-provider/dependencies.js';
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
 * the client keys are those of that database unless the options replace them.
 */
export async function providerDependencies(
  input: {
    db?: MemoryDatabase;
    options?: Partial<OidcProviderOptions>;
  } = {},
): Promise<ProviderTestDependencies> {
  const db = input.db ?? createEmptyDatabase();
  const stores = createProviderStores(db);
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

/**
 * A Hono context for the request, with the given values set.
 *
 * While the steps move from the request context to the dependencies, the
 * values are also the dependencies of the context (dependenciesOf()) and
 * properties of the context itself, so a test that still passes the context
 * to a step that now takes the dependencies keeps running.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function contextOf(request: Request = requestTo('/'), values: Record<string, unknown> = {}): any {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const c: any = new Context(request);
  const set = c.set.bind(c);
  // A value a test sets later reaches the dependencies and the property too.
  c.set = (name: string, value: unknown): void => {
    set(name, value);
    if (name === 'provider') {
      Object.assign(c, value);
      return;
    }
    const deps = c.get('provider');
    if (deps !== undefined) deps[name] = value;
    c[name] = value;
  };
  c.set('provider', {});
  for (const [name, value] of Object.entries(values)) {
    c.set(name, value);
  }
  return c;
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
  const db = input.db ?? createEmptyDatabase();
  const stores = createProviderStores(db);
  const signingKey = await rs256Key();
  const c = contextOf(input.request ?? requestTo('/'));
  const failure = await setRequestContext(c, {
    signingKeyProvider: staticKeyProvider(signingKey),
    storage: stores,
    clientResolver: createClientResolver(db),
    clientKeyResolver: createClientKeyResolver(db),
    ...input.options,
    config: { issuer: TEST_ISSUER, ...input.options?.config },
  });
  if (failure) throw new Error(`setRequestContext failed with ${failure.status}`);
  return { c, db, stores, signingKey };
}
