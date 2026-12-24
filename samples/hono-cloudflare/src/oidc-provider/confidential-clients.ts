import type { ProviderConfig } from './config.js';

export const PUBLIC_CLIENT_AUTH_METHOD = 'none';

export function acceptedClientAuthMethods<Method extends string>(
  config: Pick<ProviderConfig, 'requireConfidentialClients'>,
  methods: readonly Method[],
): Method[] {
  return config.requireConfidentialClients ? methods.filter((method) => method !== PUBLIC_CLIENT_AUTH_METHOD) : [...methods];
}

export function isPublicClientRejected(
  config: Pick<ProviderConfig, 'requireConfidentialClients'>,
  client: { readonly clientType?: string | undefined; readonly tokenEndpointAuthMethods?: readonly string[] | undefined },
): boolean {
  if (!config.requireConfidentialClients) return false;
  return client.clientType === 'public' || client.tokenEndpointAuthMethods?.includes(PUBLIC_CLIENT_AUTH_METHOD) === true;
}
