/**
 * The dependencies and requests the tests run with.
 *
 * providerDependencies() builds the dependencies of the provider the way
 * provider.ts builds them for every request (createProviderDependencies() of
 * app.ts), on an in-memory database of its own, so a step runs against the
 * same stores, resolvers and settings it has in the running provider. A test
 * of a step passes it those dependencies and the values of the request
 * directly.
 */
import type { SigningKey } from '../app/_oidc-provider/core';
import { createProviderDependencies, loadSigningKeys, type OidcProviderOptions } from '../app/_oidc-provider/app';
import { createClientKeyResolver, createClientResolver } from '../app/_oidc-provider/db/memory/clients';
import { createEmptyDatabase, type MemoryDatabase } from '../app/_oidc-provider/db/memory/database';
import { createProviderStores } from '../app/_oidc-provider/db/memory/stores';
import type { ProviderDependencies } from '../app/_oidc-provider/dependencies';
import type { ProviderRequest } from '../app/_oidc-provider/http';
import type { ProviderStores } from '../app/_oidc-provider/store';
import { rs256Key, staticKeyProvider } from './keys';

/** The issuer of the provider the tests run. */
export const TEST_ISSUER = 'https://op.example.com';

/** A request to path on the test issuer. */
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

/** A request of the Fetch API as the provider takes it. */
export function providerRequestOf(request: Request): ProviderRequest {
  return {
    method: request.method,
    query: new URL(request.url).search,
    headers: Object.fromEntries(request.headers),
    readBody: () => request.text(),
  };
}

/** A request to the test issuer, as the provider takes it. */
export function providerRequestTo(path: string, init?: RequestInit): ProviderRequest {
  return providerRequestOf(requestTo(path, init));
}

export interface ProviderTestDependencies {
  /** The dependencies of the provider, as a handler hands them to its steps. */
  deps: ProviderDependencies;
  db: MemoryDatabase;
  stores: ProviderStores;
  signingKey: SigningKey;
}

/**
 * The dependencies of the provider as provider.ts builds them for a request,
 * on a new in-memory database (or the one passed in). The stores, the clients
 * and the client keys are those of that database unless the options replace
 * the resolvers.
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
