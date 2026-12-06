/**
 * JWKS endpoint: the public keys every OP-signed token is verified with.
 *
 * All three key sets are published (general, ID Token, UserInfo) including
 * rotated-out keys, so tokens signed before a rotation keep verifying until
 * they expire. A kid appears once; of the keys without a kid only the newest
 * one (the first, since a set lists its newest key first) is published.
 *
 * Each block of publishJwks() calls one step of the endpoint
 * (_oidc-provider/endpoints/jwks/steps/), the same functions the pipelines of
 * the other frameworks call, in the same order. The blocks take the
 * dependencies of the request and return the response as a description; GET
 * turns it into the Response (http.ts toResponse()).
 */
import type { ProviderDependencies } from '../../_oidc-provider/dependencies';
import { collectPublishedKeys } from '../../_oidc-provider/endpoints/jwks/steps/collect-public-keys';
import { buildJwksDocument } from '../../_oidc-provider/endpoints/jwks/steps/export-jwks';
import { respondJwks } from '../../_oidc-provider/endpoints/jwks/steps/respond';
import type { EndpointResponse } from '../../_oidc-provider/endpoints/response';
import {
  corsPreflight,
  publicCors,
  signingKeysUnavailable,
  toResponse,
  withCors,
} from '../../_oidc-provider/http';
import { dependencies } from '../../_oidc-provider/provider';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * JWK Set に CORS のヘッダーを付けて応答する。
 *
 * GET `/.well-known/jwks.json` に、`publishJwks()` の応答で応答する。
 * 付けるのは `publicCors` のヘッダーなので、どのオリジンからも読める。
 * 署名鍵を読み込めないときは、503 の `server_error` で応答する（`signingKeysUnavailable()`）。
 */
export async function GET(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return withCors(request, publicCors, signingKeysUnavailable());
  return withCors(request, publicCors, toResponse(await publishJwks(deps)));
}

/**
 * CORS のプリフライトに、ボディなしの 204 で応答する。
 *
 * 対象は `/.well-known/jwks.json` で、応答には、どのオリジンからも GET できるようにする `publicCors` のヘッダーを付ける。
 */
export function OPTIONS(request: Request): Response {
  return corsPreflight(request, publicCors);
}

/**
 * 登録したすべての署名鍵の公開鍵を、キャッシュしてよい JWK Set の応答にして返す。
 *
 * 鍵の集合が空のとき、または鍵を書き出せないときは、500 の `server_error` の応答を返す。
 * どちらも OP の設定の問題で、呼び出し側の誤りではないためである。
 */
async function publishJwks(deps: ProviderDependencies): Promise<EndpointResponse> {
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
