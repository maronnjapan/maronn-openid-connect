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
  // [collect-signing-algorithms] 公開する署名アルゴリズムを集める — OIDC Core 1.0 §15.1 / §5.3.2
  const { idTokenSigningKeys, userinfoSigningAlgValues } = collectAdvertisedSigningKeys(deps);

  // [build-metadata] OP のメタデータを組み立てる — OIDC Discovery 1.0 §3 / RFC 8414
  const metadata = buildDiscoveryMetadata(deps, { idTokenSigningKeys, userinfoSigningAlgValues });

  // [respond] キャッシュ可能な JSON で応答する — RFC 8414 §3.2
  return respondDiscovery(metadata);
}
