/**
 * Token Introspection Endpoint (RFC 7662 §2).
 *
 * Each block of introspect() calls one step of the endpoint
 * (_oidc-provider/features/introspection/endpoints/introspection/steps/, and
 * the steps/ of a feature), the same functions the pipelines of the other
 * frameworks call, in the same order: parse the request, authenticate the
 * confidential client, resolve the token, describe it, and answer. A step
 * that throws ends in the [respond-error] block.
 *
 * The blocks take the dependencies of the request (deps) and the values the
 * mappers read from the Request (the request.ts of the endpoint, and the
 * request.ts of a feature), and return the response as a description; POST
 * turns it into the Response (http.ts toResponse()).
 *
 * Confidential clients only: a caller registered with token_endpoint_auth_method
 * 'none' is rejected with invalid_client (RFC 7662 §2.1 / RFC 9701 §5), since a
 * public client_id alone is not authentication. Responses are never cached
 * (RFC 7662 §2.2).
 */
import type { ProviderDependencies } from '../../_oidc-provider/dependencies';
import type { EndpointResponse } from '../../_oidc-provider/endpoints/response';
import { introspectionRequestOf } from '../../_oidc-provider/features/introspection/endpoints/introspection/request';
import { authenticateIntrospectionClient } from '../../_oidc-provider/features/introspection/endpoints/introspection/steps/authenticate-client';
import { describeIntrospectedToken } from '../../_oidc-provider/features/introspection/endpoints/introspection/steps/build-response';
import { parseIntrospectionRequest } from '../../_oidc-provider/features/introspection/endpoints/introspection/steps/parse-request';
import { resolveIntrospectedToken } from '../../_oidc-provider/features/introspection/endpoints/introspection/steps/resolve-token';
import { respondIntrospectionError } from '../../_oidc-provider/features/introspection/endpoints/introspection/steps/respond-error';
import { respondIntrospection } from '../../_oidc-provider/features/introspection/endpoints/introspection/steps/respond';
import { introspectionJwtRequestOf } from '../../_oidc-provider/features/jwt-introspection-response/request';
import { signIntrospectionResponse } from '../../_oidc-provider/features/jwt-introspection-response/steps/sign-response';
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
 * イントロスペクションリクエストに、`introspect()` の応答に CORS ヘッダーを付けて応答する。
 *
 * `POST /introspect` のイントロスペクションリクエストに、トークンの内容、`{ active: false }`、OAuth のエラーレスポンスのどれかで応答する。
 * CORS ヘッダーは `clientCors` の設定に従う。
 * 署名鍵を読み込めないときは、503 の `server_error` で応答する（`signingKeysUnavailable()`）。
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return withCors(request, clientCors, signingKeysUnavailable());
  return withCors(request, clientCors, toResponse(await introspect(deps, request)));
}

/**
 * CORS のプリフライトに、ボディなしの 204 で応答する。
 *
 * 対象は `/introspect` で、応答には `clientCors` のヘッダー（許可するオリジン、メソッド、ヘッダー、キャッシュしてよい秒数）を付ける。
 */
export function OPTIONS(request: Request): Response {
  return corsPreflight(request, clientCors);
}

/**
 * イントロスペクションリクエストを処理し、トークンの情報か OAuth のエラーレスポンスを返す。
 *
 * 呼び出し元はコンフィデンシャルクライアントに限る。
 * 有効なトークンにはその内容を返し、登録されていない、期限切れ、まだ有効になっていない、ローテーションで使用済みになったトークンには `{ active: false }` だけを返す。
 * `jwt-introspection-response` 機能を有効にしていれば、`application/token-introspection+jwt` を受け付ける呼び出し元には、同じ内容を署名付きの JWT で返す。
 *
 * エラーには、OAuth のエラーレスポンス（JSON）を返す。
 * - 400 `invalid_request`: リクエストが不正なとき（ボディがフォームの形式でない、`token` がないなど）。
 * - 401 `invalid_client`（`WWW-Authenticate` ヘッダー付き）: クライアントの認証に失敗したとき、または呼び出し元がパブリッククライアントのとき。
 * - 500 `server_error`: そのほかの失敗のとき（ボディを読めないときを含む）。
 * どのレスポンスもキャッシュさせない。
 *
 * @spec RFC 7662 §2
 */
async function introspect(deps: ProviderDependencies, request: Request): Promise<EndpointResponse> {
  try {
    // [parse-request] イントロスペクションリクエストを解析する — RFC 7662 §2.1
    const { params, authorization } = parseIntrospectionRequest(await introspectionRequestOf(request));

    // [authenticate-client] コンフィデンシャルクライアントを認証する — RFC 7662 §2.1 / OAuth 2.1 §2.3
    const authenticatedClientId = await authenticateIntrospectionClient(deps, params, authorization);

    // [resolve-token] 提示されたトークンを取得する — RFC 7662 §2.1
    const resolved = await resolveIntrospectedToken(deps, params, authenticatedClientId);

    // [build-response] トークンの情報をまとめる（有効かどうか） — RFC 7662 §2.2
    const introspection = describeIntrospectedToken(resolved);

    // [sign-response] (feature: jwt-introspection-response) 求められたら署名付き JWT で応答する — RFC 9701 §4 / §5
    const signed = await signIntrospectionResponse(deps, introspectionJwtRequestOf(request), introspection, authenticatedClientId);
    if (signed) return signed;

    // [respond] 応答する（no-store） — RFC 7662 §2.2
    return respondIntrospection({ status: 200, body: introspection });
  } catch (error) {
    // [respond-error] OAuth のエラーレスポンスで応答する — RFC 7662 §2.3 / RFC 6749 §5.2
    return respondIntrospectionError(error);
  }
}
