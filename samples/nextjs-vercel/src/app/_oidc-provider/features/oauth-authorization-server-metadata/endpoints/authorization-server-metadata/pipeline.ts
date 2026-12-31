import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderResponse,
  type ProviderRoute,
} from '../../../../endpoints/handler';
import { buildDiscoveryMetadata } from './steps/build-metadata';
import { collectAdvertisedSigningKeys } from './steps/collect-signing-algorithms';
import { respondDiscovery } from './steps/respond';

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
