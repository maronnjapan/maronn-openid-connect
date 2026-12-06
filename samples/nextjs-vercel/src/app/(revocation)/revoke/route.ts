/**
 * Token Revocation Endpoint (RFC 7009 §2).
 *
 * Each block of revoke() calls one step of the endpoint
 * (_oidc-provider/features/revocation/endpoints/revocation/steps/), the same
 * functions the pipelines of the other frameworks call, in the same order:
 * parse the request, authenticate the client, resolve the token, revoke it
 * with its grant siblings, and answer. A step that throws ends in the
 * [respond-error] block.
 *
 * The blocks take the dependencies of the request (deps) and the values the
 * mapper reads from the Request (the request.ts of the endpoint), and return
 * the response as a description; POST turns it into the Response (http.ts
 * toResponse()).
 *
 * Confidential clients authenticate with their registered method; public
 * clients registered with token_endpoint_auth_method=none identify themselves
 * with client_id alone (RFC 7009 §2.1). "Revoked" and "not found" both answer
 * 200 with no body, so the endpoint reveals nothing about which tokens exist
 * (§2.2). Revoking a refresh token also revokes the access tokens of the same
 * grant (§2.1 SHOULD).
 */
import type { ProviderDependencies } from '../../_oidc-provider/dependencies';
import type { EndpointResponse } from '../../_oidc-provider/endpoints/response';
import { revocationRequestOf } from '../../_oidc-provider/features/revocation/endpoints/revocation/request';
import { authenticateRevocationClient } from '../../_oidc-provider/features/revocation/endpoints/revocation/steps/authenticate-client';
import { parseRevocationRequest } from '../../_oidc-provider/features/revocation/endpoints/revocation/steps/parse-request';
import { resolveRevocationTokenTarget } from '../../_oidc-provider/features/revocation/endpoints/revocation/steps/resolve-token';
import { respondRevocationError } from '../../_oidc-provider/features/revocation/endpoints/revocation/steps/respond-error';
import { respondRevocation } from '../../_oidc-provider/features/revocation/endpoints/revocation/steps/respond';
import { revokeToken } from '../../_oidc-provider/features/revocation/endpoints/revocation/steps/revoke-token';
import {
  clientCors,
  corsPreflight,
  signingKeysUnavailable,
  toResponse,
  withCors,
} from '../../_oidc-provider/http';
import { dependencies } from '../../_oidc-provider/provider';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * 失効リクエストに、`revoke()` の応答に CORS ヘッダーを付けて応答する。
 *
 * `POST /revoke` の失効リクエストに、ボディが空の 200 か、OAuth のエラーレスポンスで応答する。
 * CORS ヘッダーは `clientCors` の設定に従う。
 * 署名鍵を読み込めないときは、ほかのエンドポイントと同じく 503 の `server_error` で応答する（`signingKeysUnavailable()`）。
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return withCors(request, clientCors, signingKeysUnavailable());
  return withCors(request, clientCors, toResponse(await revoke(deps, request)));
}

/**
 * CORS のプリフライトに、ボディなしの 204 で応答する。
 *
 * 対象は `/revoke` で、応答には `clientCors` のヘッダー（許可するオリジン、メソッド、ヘッダー、キャッシュしてよい秒数）を付ける。
 */
export function OPTIONS(request: Request): Response {
  return corsPreflight(request, clientCors);
}

/**
 * 失効リクエストを処理し、ボディが空の 200 か OAuth のエラーレスポンスを返す。
 *
 * トークンがそのクライアントに発行されたものなら失効させ、リフレッシュトークンのときは同じグラントのアクセストークンも失効させる。
 * 成功したときは、トークンが見つからなかったときも含めて、空のボディの 200 を返す。
 * パブリッククライアントは、`client_id` だけで自分を示す。
 *
 * エラーには、OAuth のエラーレスポンス（JSON）を返す。
 * - 400 `invalid_request`: リクエストが不正なとき（ボディがフォームの形式でない、`token` がないなど）。
 * - 400 `invalid_grant`: トークンがほかのクライアントに発行されたものであるとき。
 * - 401 `invalid_client`（`WWW-Authenticate` ヘッダー付き）: クライアントの認証に失敗したとき。
 * - 500 `server_error`: そのほかの失敗のとき（ボディを読めないときを含む）。
 * どのレスポンスもキャッシュさせない。
 *
 * @spec RFC 7009 §2
 */
async function revoke(deps: ProviderDependencies, request: Request): Promise<EndpointResponse> {
  try {
    // [parse-request] 失効リクエストを解析する — RFC 7009 §2.1
    const { params, authorization } = parseRevocationRequest(await revocationRequestOf(request));

    // [authenticate-client] クライアントを認証する — RFC 7009 §2.1 / OAuth 2.1 §2.3
    const authenticatedClientId = await authenticateRevocationClient(deps, params, authorization);

    // [resolve-token] 提示されたトークンを取得する — RFC 7009 §2.1
    const { token, resolved } = await resolveRevocationTokenTarget(deps, params, authenticatedClientId);

    // [revoke-token] トークンと同じグラントのトークンを失効させる — RFC 7009 §2.1
    await revokeToken(deps, token, resolved, authenticatedClientId);

    // [respond] 空のボディの 200 で応答する — RFC 7009 §2.2
    return respondRevocation();
  } catch (error) {
    // [respond-error] OAuth のエラーレスポンスで応答する — RFC 7009 §2.2.1
    return respondRevocationError(error);
  }
}
