import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderResponse,
  type ProviderRoute,
} from '../handler.js';
import { collectPublishedKeys } from './steps/collect-public-keys.js';
import { buildJwksDocument } from './steps/export-jwks.js';
import { respondJwks } from './steps/respond.js';

export const jwksRoute = {
  path: '/.well-known/jwks.json',
  handlers: { GET: handleJwksRequest },
  cors: 'public',
} satisfies ProviderRoute;

async function handleJwksRequest({ deps }: EndpointInput): Promise<ProviderResponse> {
  return toResponse(await serveJwks(deps));
}

async function serveJwks(deps: ProviderDependencies): Promise<EndpointResponse> {
  try {
    const keys = collectPublishedKeys(deps);

    const jwks = await buildJwksDocument(keys);

    return respondJwks(jwks);
  } catch {
    // [^jwks.pipeline.1]
    return { status: 500, body: { error: 'server_error' } };
  }
}
