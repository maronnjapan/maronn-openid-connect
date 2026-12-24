import type { ProviderConfig } from './config.js';

export const MTLS_ALIAS_ENDPOINT_PATHS: Readonly<Record<string, string>> = {
  token_endpoint: '/token',
  userinfo_endpoint: '/userinfo',
  introspection_endpoint: '/introspect',
  revocation_endpoint: '/revoke',
  pushed_authorization_request_endpoint: '/par',
  device_authorization_endpoint: '/device_authorization',
  backchannel_authentication_endpoint: '/backchannel_authentication',
  registration_endpoint: '/register',
};

export function publishedMtlsEndpointAliases(config: Pick<ProviderConfig, 'mtlsEndpointAliases'>): Record<string, string> {
  const aliases: Record<string, string> = {};
  for (const name of Object.keys(MTLS_ALIAS_ENDPOINT_PATHS)) {
    const alias: unknown = config.mtlsEndpointAliases[name];
    if (typeof alias === 'string' && alias !== '') aliases[name] = alias;
  }
  return aliases;
}

export function mtlsEndpointAliasOf(config: Pick<ProviderConfig, 'mtlsEndpointAliases'>, path: string): string | undefined {
  const aliases = publishedMtlsEndpointAliases(config);
  for (const [name, endpointPath] of Object.entries(MTLS_ALIAS_ENDPOINT_PATHS)) {
    if (endpointPath === path && aliases[name] !== undefined) return aliases[name];
  }
  return undefined;
}
