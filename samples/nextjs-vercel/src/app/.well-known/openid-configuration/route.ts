/**
 * OpenID Provider Configuration (OIDC Discovery 1.0 §4).
 *
 * Each block of discovery() calls one step of the endpoint
 * (_oidc-provider/endpoints/discovery/steps/), the same functions the
 * pipelines of the other frameworks call, in the same order. The blocks take
 * the dependencies of the request and return the response as a description;
 * GET turns it into the Response (http.ts toResponse()).
 */
import type { ProviderDependencies } from '../../_oidc-provider/dependencies';
import { buildDiscoveryMetadata } from '../../_oidc-provider/endpoints/discovery/steps/build-metadata';
import { collectAdvertisedSigningKeys } from '../../_oidc-provider/endpoints/discovery/steps/collect-signing-algorithms';
import { respondDiscovery } from '../../_oidc-provider/endpoints/discovery/steps/respond';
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
 * OP のメタデータに CORS のヘッダーを付けて応答する。
 *
 * GET `/.well-known/openid-configuration` に、`discovery()` の応答で応答する。
 * 付けるのは `publicCors` のヘッダーなので、どのオリジンからも読める。
 * 署名鍵を読み込めないときは、503 の `server_error` で応答する（`signingKeysUnavailable()`）。
 * 公開する ID トークンと UserInfo の署名アルゴリズムは、署名鍵から求めるためである。
 */
export async function GET(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return withCors(request, publicCors, signingKeysUnavailable());
  return withCors(request, publicCors, toResponse(discovery(deps)));
}

/**
 * CORS のプリフライトに、ボディなしの 204 で応答する。
 *
 * 対象は `/.well-known/openid-configuration` で、応答には、どのオリジンからも GET できるようにする `publicCors` のヘッダーを付ける。
 */
export function OPTIONS(request: Request): Response {
  return corsPreflight(request, publicCors);
}

/**
 * OP のメタデータを、キャッシュしてよい JSON の応答にして返す。
 *
 * メタデータには、ID トークンと UserInfo の署名鍵から求めた署名アルゴリズムと、有効な機能が加える項目を含む。
 *
 * @throws {Error} `buildDiscoveryMetadata()` が設定の誤り（`issuer` が正しい URL でないなど）を見つけたとき。
 * @spec OIDC Discovery 1.0 §4
 */
function discovery(deps: ProviderDependencies): EndpointResponse {
  // [collect-signing-algorithms] 公開する署名アルゴリズムを集める — OIDC Core 1.0 §15.1 / §5.3.2
  const { idTokenSigningKeys, userinfoSigningAlgValues } = collectAdvertisedSigningKeys(deps);

  // [build-metadata] OP のメタデータを組み立てる — OIDC Discovery 1.0 §3 / RFC 8414
  const metadata = buildDiscoveryMetadata(deps, { idTokenSigningKeys, userinfoSigningAlgValues });

  // [respond] キャッシュ可能な JSON で応答する — RFC 8414 §3.2
  return respondDiscovery(metadata);
}
