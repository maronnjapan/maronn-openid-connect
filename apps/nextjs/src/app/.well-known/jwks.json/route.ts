/**
 * JWKS endpoint (API layer).
 * Serves the public keys used to verify token signatures.
 *
 * Each block below calls one step of the endpoint (steps/), one box of
 * `maronn-oidc graph --detail steps --endpoint jwks`.
 */
import { collectPublishedKeys } from '../../_oidc-provider/endpoints/jwks/steps/collect-public-keys';
import { buildJwksDocument } from '../../_oidc-provider/endpoints/jwks/steps/export-jwks';
import { respondJwks } from '../../_oidc-provider/endpoints/jwks/steps/respond';
import type { ProviderDependencies } from '../../_oidc-provider/dependencies';
import type { EndpointResponse } from '../../_oidc-provider/endpoints/response';
import { corsPreflight, publicCors, signingKeysUnavailable, toResponse, withCors } from '../../_oidc-provider/http';
import { dependencies } from '../../_oidc-provider/provider';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * `GET /.well-known/jwks.json` に、`serveJwks()` が返すレスポンスの記述から作ったレスポンスで応答する。
 *
 * 依存は `dependencies()`（`provider.ts`）でリクエストごとに組み立てる。
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 * どの応答にも、`publicCors` の CORS のヘッダーを付けるので、どのオリジンからも読める。
 */
export async function GET(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return withCors(request, publicCors, signingKeysUnavailable());
  return withCors(request, publicCors, toResponse(await serveJwks(deps)));
}

/**
 * CORS のプリフライトに、ボディなしの 204 で応答する。
 *
 * 対象は `/.well-known/jwks.json` で、応答には、どのオリジンからも GET できるようにする `publicCors` のヘッダーを付ける。
 */
export function OPTIONS(request: Request): Response {
  return corsPreflight(request, publicCors);
}

/** JWKS のステップを順に呼び、公開鍵の JWK Set を返すレスポンスの記述を返す。 */
async function serveJwks(deps: ProviderDependencies): Promise<EndpointResponse> {
  try {
    // [collect-public-keys] 登録済みの署名鍵をすべて集める
    const keys = collectPublishedKeys(deps);

    // [export-jwks] 公開鍵を JWK Set にまとめる — RFC 7517 §5
    const jwks = await buildJwksDocument(keys);

    // [respond] キャッシュ可能な JWK Set で応答する
    return respondJwks(jwks);
  } catch {
    // An empty key set (or a key that cannot be exported) is a configuration
    // problem of the OP, never the caller's.
    return { status: 500, body: { error: 'server_error' } };
  }
}
