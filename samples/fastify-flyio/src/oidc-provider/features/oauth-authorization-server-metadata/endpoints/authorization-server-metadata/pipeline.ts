import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderResponse,
  type ProviderRoute,
} from '../../../../endpoints/handler.js';
import { buildDiscoveryMetadata } from './steps/build-metadata.js';
import { collectAdvertisedSigningKeys } from './steps/collect-signing-algorithms.js';
import { respondDiscovery } from './steps/respond.js';

export const authorizationServerMetadataRoute = {
  path: '/.well-known/oauth-authorization-server',
  handlers: { GET: handleAuthorizationServerMetadataRequest },
  cors: 'public',
} satisfies ProviderRoute;

async function handleAuthorizationServerMetadataRequest({ deps }: EndpointInput): Promise<ProviderResponse> {
  return toResponse(await authorizationServerMetadata(deps));
}

async function authorizationServerMetadata(deps: ProviderDependencies): Promise<EndpointResponse> {
  const { idTokenSigningKeys, userinfoSigningAlgValues } = collectAdvertisedSigningKeys(deps);

  const metadata = buildDiscoveryMetadata(deps, { idTokenSigningKeys, userinfoSigningAlgValues });

  return respondDiscovery(metadata);
}
