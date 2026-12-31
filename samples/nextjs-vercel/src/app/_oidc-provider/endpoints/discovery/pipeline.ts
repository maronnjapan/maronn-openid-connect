import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderResponse,
  type ProviderRoute,
} from '../handler';
import { buildDiscoveryMetadata } from './steps/build-metadata';
import { collectAdvertisedSigningKeys } from './steps/collect-signing-algorithms';
import { respondDiscovery } from './steps/respond';

export const discoveryRoute = {
  path: '/.well-known/openid-configuration',
  handlers: { GET: handleDiscoveryRequest },
  cors: 'public',
} satisfies ProviderRoute;

async function handleDiscoveryRequest({ deps }: EndpointInput): Promise<ProviderResponse> {
  return toResponse(await discovery(deps));
}

async function discovery(deps: ProviderDependencies): Promise<EndpointResponse> {
  const { idTokenSigningKeys, userinfoSigningAlgValues } = collectAdvertisedSigningKeys(deps);

  const metadata = buildDiscoveryMetadata(deps, { idTokenSigningKeys, userinfoSigningAlgValues });

  return respondDiscovery(metadata);
}
