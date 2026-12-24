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
    // [collect-public-keys] 登録済みの署名鍵をすべて集める
    const keys = collectPublishedKeys(deps);

    // [export-jwks] 公開鍵を JWK Set にまとめる — RFC 7517 §5
    const jwks = await buildJwksDocument(keys);

    // [respond] キャッシュ可能な JWK Set で応答する
    return respondJwks(jwks);
  } catch {
    // [^jwks.pipeline.1]
    return { status: 500, body: { error: 'server_error' } };
  }
}
