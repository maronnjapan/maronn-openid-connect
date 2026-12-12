/**
 * Token Revocation endpoint (API layer).
 * RFC 7009 Section 2
 *
 * Each block below calls one step (one box of
 * `maronn-oidc graph --detail steps --endpoint revocation`): parse the
 * request, authenticate the client, resolve the token, revoke it with its
 * grant siblings, and answer. A step that throws ends in
 * respondRevocationError().
 *
 * Confidential clients authenticate with their registered secret method. Public
 * clients registered with token_endpoint_auth_method=none identify themselves
 * with client_id only (RFC 7009 §2.1).
 * Always returns 200 OK with no body for both "revoked" and "not found" cases
 * to prevent client side-channels (RFC 7009 Section 2.2).
 *
 * With the mtls extension, the (feature: mtls) block before client
 * authentication compares the client certificate of the request with the
 * certificates of a client registered with self_signed_tls_client_auth, or
 * with the subject of a client registered with tls_client_auth, and
 * [authenticate-client] takes its result as the authentication of the client
 * (RFC 8705 §2.1 / §2.2).
 */
import { mtlsRequestOf } from '../../_oidc-provider/features/mtls/request';
import { authenticateMtlsRevocationClient } from '../../_oidc-provider/features/mtls/steps/authenticate-mtls-revocation-client';
import { revocationRequestOf } from '../../_oidc-provider/features/revocation/request';
import { authenticateRevocationClient } from '../../_oidc-provider/features/revocation/endpoints/revocation/steps/authenticate-client';
import { parseRevocationRequest } from '../../_oidc-provider/features/revocation/endpoints/revocation/steps/parse-request';
import { resolveRevocationTokenTarget } from '../../_oidc-provider/features/revocation/endpoints/revocation/steps/resolve-token';
import { respondRevocationError } from '../../_oidc-provider/features/revocation/endpoints/revocation/steps/respond-error';
import { respondRevocation } from '../../_oidc-provider/features/revocation/endpoints/revocation/steps/respond';
import { revokeToken } from '../../_oidc-provider/features/revocation/endpoints/revocation/steps/revoke-token';
import type { ProviderDependencies } from '../../_oidc-provider/dependencies';
import type { EndpointResponse } from '../../_oidc-provider/endpoints/response';
import { clientCors, corsPreflight, signingKeysUnavailable, toResponse, withCors } from '../../_oidc-provider/http';
import { dependencies } from '../../_oidc-provider/provider';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * `POST /revoke` に、`revoke()` が返すレスポンスの記述から作ったレスポンスで応答する。
 *
 * 依存は `dependencies()`（`provider.ts`）でリクエストごとに組み立てる。
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 * どの応答にも、`clientCors` の CORS のヘッダーを付ける。
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return withCors(request, clientCors, signingKeysUnavailable());
  return withCors(request, clientCors, toResponse(await revoke(deps, request)));
}

/**
 * CORS のプリフライトに、ボディなしの 204 で応答する。
 *
 * 対象は `/revoke` で、応答には、`clientCors` のヘッダー（許可するオリジン、メソッド、ヘッダー、キャッシュしてよい秒数）を付ける。
 */
export function OPTIONS(request: Request): Response {
  return corsPreflight(request, clientCors);
}

/**
 * 失効エンドポイントのステップを順に呼び、空のボディの 200 かエラーのレスポンスの記述を返す。
 */
async function revoke(deps: ProviderDependencies, request: Request): Promise<EndpointResponse> {
  try {
    // [parse-request] 失効リクエストを解析する — RFC 7009 §2.1
    const { params, authorization } = parseRevocationRequest(await revocationRequestOf(request));

    // [authenticate-mtls-revocation-client] (feature: mtls) クライアント証明書でクライアントを認証する — RFC 8705 §2 / §2.1 / §2.2
    const mutualTls = await authenticateMtlsRevocationClient(deps, mtlsRequestOf(request), params);

    // [authenticate-client] クライアントを認証する — RFC 7009 §2.1 / OAuth 2.1 §2.3
    const authenticatedClientId = await authenticateRevocationClient(deps, params, authorization, mutualTls);

    // [resolve-token] 提示されたトークンを取得する — RFC 7009 §2.1
    const { token, resolved } = await resolveRevocationTokenTarget(deps, params, authenticatedClientId);

    // [revoke-token] トークンと同じグラントのトークンを失効させる — RFC 7009 §2.1
    await revokeToken(deps, token, resolved, authenticatedClientId);

    // [respond] 空のボディの 200 で応答する — RFC 7009 §2.2
    return respondRevocation();
  } catch (error) {
    return respondRevocationError(error);
  }
}
