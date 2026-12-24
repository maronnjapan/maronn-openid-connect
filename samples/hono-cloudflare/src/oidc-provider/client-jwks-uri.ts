import {
  createClientJwksUriCache,
  isClientJwksUriError,
  validateClientJwksUri,
  withClientJwksUriKeys,
  type ClientJwksUriCache,
  type ClientJwksUriLoadOptions,
  type ClientKeyResolver,
} from './core/index.js';
import type { ClientRegistration, ProviderConfig, RegisteredClient } from './config.js';
import type { ProviderDependencies } from './dependencies.js';

const registry = globalThis as typeof globalThis & { __oidcClientJwksUriCache?: ClientJwksUriCache };

export const clientJwksUriCache: ClientJwksUriCache = (registry.__oidcClientJwksUriCache ??= createClientJwksUriCache());

export type GetClientKeyResolverDependencies = Pick<ProviderDependencies, 'clientKeyResolver' | 'outboundFetch' | 'config' | 'clientResolver'>;

export function getClientKeyResolver(deps: GetClientKeyResolverDependencies): ClientKeyResolver {
  const base: ClientKeyResolver = deps.clientKeyResolver;
  return withRegisteredClientJwksUri(deps, base, { fetch: deps.outboundFetch });
}

export function withRegisteredClientJwksUri(
  deps: Pick<ProviderDependencies, 'config' | 'clientResolver'>,
  base: ClientKeyResolver,
  options: { fetch?: typeof fetch; cache?: ClientJwksUriCache } = {},
): ClientKeyResolver {
  const config: ProviderConfig = deps.config;
  const cache = options.cache ?? clientJwksUriCache;
  const loadOptions = clientJwksUriLoadOptionsOf(config, options.fetch);
  return withClientJwksUriKeys(base, {
    purposes: config.clientJwksUriPurposes,
    async findJwksUri(clientId) {
      const client = (await deps.clientResolver.findClient(clientId)) as RegisteredClient | null;
      return client?.jwksUri;
    },
    async load(uri, hint) {
      try {
        return await cache.load(uri, hint, loadOptions);
      } catch (error) {
        if (isClientJwksUriError(error)) {
          console.warn(`[oidc-provider] could not use the jwks_uri at ${hostOf(uri)}: ${error.message}`);
        }
        throw error;
      }
    },
  });
}

export function clientJwksUriLoadOptionsOf(config: ProviderConfig, fetch?: typeof globalThis.fetch): ClientJwksUriLoadOptions {
  return {
    ...(fetch === undefined ? {} : { fetch }),
    policy: { allowInsecure: config.allowInsecureClientJwksUri },
    ttlSeconds: config.clientJwksUriCacheTtlSeconds,
    minTtlSeconds: config.clientJwksUriCacheMinTtlSeconds,
    maxTtlSeconds: config.clientJwksUriCacheMaxTtlSeconds,
    refetchIntervalSeconds: config.clientJwksUriRefetchIntervalSeconds,
    timeoutMs: config.clientJwksUriTimeoutMs,
    maxBytes: config.clientJwksUriMaxBytes,
    maxKeys: config.clientJwksUriMaxKeys,
    maxEntries: config.clientJwksUriCacheMaxEntries,
  };
}

function hostOf(uri: string): string {
  try {
    return new URL(uri).host;
  } catch {
    return '(an invalid URL)';
  }
}

export function assertClientJwksUriRegistration(client: ClientRegistration): void {
  if (client.jwksUri === undefined) return;
  try {
    validateClientJwksUri(client.jwksUri, { allowInsecure: true });
  } catch (error) {
    throw new Error(`Client ${client.clientId} has an invalid jwksUri: ${(error as Error).message}`);
  }
  if (Object.values(client.keys ?? {}).some((keySet) => (keySet?.keys.length ?? 0) > 0)) {
    throw new Error(`Client ${client.clientId} registers both jwksUri and keys: register one of them (RFC 7591 §2)`);
  }
}
