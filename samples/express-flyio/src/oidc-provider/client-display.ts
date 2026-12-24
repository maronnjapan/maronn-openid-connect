import type { ClientResolver } from './core/index.js';
import type { ProviderConfig, RegisteredClient } from './config.js';

export interface ClientDisplay {
  clientId: string;
  name?: string;
  logoUri?: string;
  policyUri?: string;
  tosUri?: string;
  clientUri?: string;
}

export interface ClientDisplayUriPolicy {
  allowInsecure: boolean;
  allowedHosts?: readonly string[];
}

export async function resolveClientDisplay(
  clientResolver: ClientResolver,
  config: Pick<ProviderConfig, 'allowInsecureClientDisplayUris' | 'requireClientDisplayUriHostMatch'>,
  clientId: string,
): Promise<ClientDisplay> {
  const client = (await clientResolver.findClient(clientId)) as RegisteredClient | null;
  if (client === null) {
    return { clientId };
  }
  const anyHost: ClientDisplayUriPolicy = { allowInsecure: config.allowInsecureClientDisplayUris };
  const redirectUriHosts: ClientDisplayUriPolicy = config.requireClientDisplayUriHostMatch
    ? { ...anyHost, allowedHosts: hostsOf(client.redirectUris) }
    : anyHost;
  const logoUri = selectClientDisplayUri(client.logoUri, redirectUriHosts);
  const policyUri = selectClientDisplayUri(client.policyUri, redirectUriHosts);
  const tosUri = selectClientDisplayUri(client.tosUri, anyHost);
  const clientUri = selectClientDisplayUri(client.clientUri, anyHost);
  return {
    clientId,
    ...(client.clientName === undefined || client.clientName === '' ? {} : { name: client.clientName }),
    ...(logoUri === undefined ? {} : { logoUri }),
    ...(policyUri === undefined ? {} : { policyUri }),
    ...(tosUri === undefined ? {} : { tosUri }),
    ...(clientUri === undefined ? {} : { clientUri }),
  };
}

export function selectClientDisplayUri(uri: string | undefined, policy: ClientDisplayUriPolicy): string | undefined {
  if (uri === undefined) return undefined;
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:' && !(policy.allowInsecure && url.protocol === 'http:')) {
    return undefined;
  }
  if (policy.allowedHosts !== undefined && !policy.allowedHosts.includes(url.host)) {
    return undefined;
  }
  return uri;
}

function hostsOf(uris: readonly string[]): string[] {
  const hosts = new Set<string>();
  for (const uri of uris) {
    try {
      hosts.add(new URL(uri).host);
    } catch {
    }
  }
  return [...hosts];
}
