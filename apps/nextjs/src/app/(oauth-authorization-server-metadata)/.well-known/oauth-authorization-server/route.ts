/**
 * OAuth 2.0 Authorization Server Metadata endpoint (API layer).
 * RFC 8414 Section 3
 *
 * Each block below calls one step (one box of
 * `maronn-oidc graph --detail steps --endpoint authorization-server-metadata`):
 * the steps of the discovery endpoint, with the members of zero elements left
 * out before the answer (RFC 8414 §3.2).
 */
import { buildDiscoveryMetadata } from '../../../_oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/steps/build-metadata';
import { collectAdvertisedSigningKeys } from '../../../_oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/steps/collect-signing-algorithms';
import { omitEmptyArrays } from '../../../_oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/steps/omit-empty-arrays';
import { respondDiscovery } from '../../../_oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/steps/respond';
import type { ProviderDependencies } from '../../../_oidc-provider/dependencies';
import type { EndpointResponse } from '../../../_oidc-provider/endpoints/response';
import { corsPreflight, publicCors, signingKeysUnavailable, toResponse, withCors } from '../../../_oidc-provider/http';
import { dependencies } from '../../../_oidc-provider/provider';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * `GET /.well-known/oauth-authorization-server` に、`authorizationServerMetadata()` が返すレスポンスの記述から作ったレスポンスで応答する。
 *
 * 依存は `dependencies()`（`provider.ts`）でリクエストごとに組み立てる。
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 * どの応答にも、`publicCors` の CORS のヘッダーを付けるので、どのオリジンからも読める。
 */
export async function GET(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return withCors(request, publicCors, signingKeysUnavailable());
  return withCors(request, publicCors, toResponse(authorizationServerMetadata(deps)));
}

/**
 * CORS のプリフライトに、ボディなしの 204 で応答する。
 *
 * 対象は `/.well-known/oauth-authorization-server` で、応答には、どのオリジンからも GET できるようにする `publicCors` のヘッダーを付ける。
 */
export function OPTIONS(request: Request): Response {
  return corsPreflight(request, publicCors);
}

/** 認可サーバーのメタデータのステップを順に呼び、メタデータを返すレスポンスの記述を返す。 */
function authorizationServerMetadata(deps: ProviderDependencies): EndpointResponse {
  // [collect-signing-algorithms] 公開する署名アルゴリズムを集める — OIDC Core 1.0 §15.1 / §5.3.2
  const { idTokenSigningKeys, userinfoSigningAlgValues } = collectAdvertisedSigningKeys(deps);

  // [build-metadata] OP のメタデータを組み立てる — OIDC Discovery 1.0 §3 / RFC 8414
  const metadata = buildDiscoveryMetadata(deps, { idTokenSigningKeys, userinfoSigningAlgValues });

  // [omit-empty-arrays] 要素が 0 の配列の項目を除く — RFC 8414 §3.2
  const serverMetadata = omitEmptyArrays(metadata);

  // [respond] キャッシュ可能な JSON で応答する — RFC 8414 §3.2
  return respondDiscovery(serverMetadata);
}
