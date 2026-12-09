/**
 * Token Introspection endpoint (API layer).
 * RFC 7662 Section 2
 *
 * Each block below calls one step (one box of
 * `maronn-oidc graph --detail steps --endpoint introspection`): parse the
 * request, authenticate the confidential client, resolve the token, describe
 * it, and answer. A step that throws ends in respondIntrospectionError().
 *
 * Confidential client only — a caller registered with
 * token_endpoint_auth_method 'none' is rejected with invalid_client
 * (RFC 7662 §2.1 / RFC 9701 §5), because a public client_id alone is not
 * authentication. Response is always cache-busting per RFC 7662 Section 2.2.
 */
import { introspectionAcceptOf } from '../../_oidc-provider/features/jwt-introspection-response/request';
import { signIntrospectionResponse } from '../../_oidc-provider/features/jwt-introspection-response/steps/sign-response';
import { introspectionRequestOf } from '../../_oidc-provider/features/introspection/request';
import { authenticateIntrospectionClient } from '../../_oidc-provider/features/introspection/endpoints/introspection/steps/authenticate-client';
import { describeIntrospectedToken } from '../../_oidc-provider/features/introspection/endpoints/introspection/steps/build-response';
import { parseIntrospectionRequest } from '../../_oidc-provider/features/introspection/endpoints/introspection/steps/parse-request';
import { resolveIntrospectedToken } from '../../_oidc-provider/features/introspection/endpoints/introspection/steps/resolve-token';
import { respondIntrospectionError } from '../../_oidc-provider/features/introspection/endpoints/introspection/steps/respond-error';
import { respondIntrospection } from '../../_oidc-provider/features/introspection/endpoints/introspection/steps/respond';
import type { ProviderDependencies } from '../../_oidc-provider/dependencies';
import type { EndpointResponse } from '../../_oidc-provider/endpoints/response';
import { clientCors, corsPreflight, signingKeysUnavailable, toResponse, withCors } from '../../_oidc-provider/http';
import { dependencies } from '../../_oidc-provider/provider';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * `POST /introspect` に、`introspect()` が返すレスポンスの記述から作ったレスポンスで応答する。
 *
 * 依存は `dependencies()`（`provider.ts`）でリクエストごとに組み立てる。
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 * どの応答にも、`clientCors` の CORS のヘッダーを付ける。
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return withCors(request, clientCors, signingKeysUnavailable());
  return withCors(request, clientCors, toResponse(await introspect(deps, request)));
}

/**
 * CORS のプリフライトに、ボディなしの 204 で応答する。
 *
 * 対象は `/introspect` で、応答には、`clientCors` のヘッダー（許可するオリジン、メソッド、ヘッダー、キャッシュしてよい秒数）を付ける。
 */
export function OPTIONS(request: Request): Response {
  return corsPreflight(request, clientCors);
}

/**
 * イントロスペクションエンドポイントのステップを順に呼び、トークンの情報（JSON か、機能が署名した JWT）かエラーのレスポンスの記述を返す。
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
    const signed = await signIntrospectionResponse(deps, introspectionAcceptOf(request), introspection, authenticatedClientId);
    if (signed) return signed;

    // [respond] 応答する（no-store） — RFC 7662 §2.2
    return respondIntrospection({ status: 200, body: introspection });
  } catch (error) {
    return respondIntrospectionError(error);
  }
}
