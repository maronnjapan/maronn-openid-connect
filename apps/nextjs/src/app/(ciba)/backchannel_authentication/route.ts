/**
 * EXPERIMENTAL — Backchannel Authentication Endpoint (CIBA Core 1.0, poll mode).
 *
 * Generated because the OP was created with `--enable ciba`. Backed by
 * @maronn-openid-connect/experimental, whose API is NOT stable: it may change in a breaking
 * way between releases. Do not build production code on it without pinning the
 * version.
 *
 * The consumption device (a call-center console, a kiosk, a smart speaker
 * backend) POSTs here — back channel, client-authenticated — with a login_hint
 * naming the user, and receives an auth_req_id it polls the token endpoint
 * with. The user approves or denies on their own browser at /ciba.
 *
 * Each block of backchannelAuthentication() calls one step of the endpoint
 * (_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/),
 * the same functions the pipelines of the other frameworks call, in the same
 * order: parse the request, authenticate the client, check the requested
 * scopes, create the pending request for the user of the login_hint
 * (resolveCibaUser() of _oidc-provider/features/ciba/user.ts), and answer. A
 * step that throws ends in the [respond-error] block.
 *
 * The blocks take the dependencies of the request (deps) and the values the
 * mapper reads from the Request (the request.ts of the endpoint), and return
 * the response as a description; POST turns it into the Response (http.ts
 * toResponse()).
 *
 * NOTE (CIBA §15): the login_hint is a user identifier and therefore PII. Never
 * log it, and never echo it in an error_description. Rate limiting is left to
 * the deployment layer (reverse proxy / platform); the in-band defenses are
 * mandatory client authentication, the fixed unknown_user_id wording, and the
 * per-subject pending-request cap (config.ts).
 */
import type { ProviderDependencies } from '../../_oidc-provider/dependencies';
import type { EndpointResponse } from '../../_oidc-provider/endpoints/response';
import { backchannelAuthenticationRequestOf } from '../../_oidc-provider/features/ciba/endpoints/backchannel-authentication/request';
import { authenticateCibaClient } from '../../_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/authenticate-client';
import { createBackchannelAuthenticationRequest } from '../../_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/create-request';
import { parseBackchannelAuthenticationRequest } from '../../_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/parse-request';
import { respondBackchannelAuthenticationError } from '../../_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/respond-error';
import { respondBackchannelAuthentication } from '../../_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/respond';
import { validateCibaClientScope } from '../../_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/validate-client-scope';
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
 * 認証リクエストに、`backchannelAuthentication()` の応答に CORS ヘッダーを付けて応答する。
 *
 * `POST /backchannel_authentication` に、キャッシュを禁じた JSON（`/token` のポーリングに使う `auth_req_id` か、OAuth のエラーレスポンス）で応答する。
 * CORS ヘッダーは `clientCors` の設定に従う。
 * 署名鍵を読み込めないときは、ほかのエンドポイントと同じく 503 の `server_error` で応答する（`signingKeysUnavailable()`）。
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return withCors(request, clientCors, signingKeysUnavailable());
  return withCors(request, clientCors, toResponse(await backchannelAuthentication(deps, request)));
}

/**
 * CORS のプリフライトに、ボディなしの 204 で応答する。
 *
 * 対象は `/backchannel_authentication` で、応答には `clientCors` のヘッダー（許可するオリジン、メソッド、ヘッダー、キャッシュしてよい秒数）を付ける。
 */
export function OPTIONS(request: Request): Response {
  return corsPreflight(request, clientCors);
}

/**
 * 認証リクエストを検証して保存し、`auth_req_id` を含む応答か OAuth のエラーレスポンスを返す。
 *
 * CIBA の認証リクエストを次の順に処理し、どこかで失敗すれば OAuth のエラーレスポンスを返す。
 * - ボディが `application/x-www-form-urlencoded` で、同じパラメータが繰り返されていないことを確かめる（`invalid_request`）。
 * - クライアントを認証する（失敗したときのステータスは `TokenError` のもので、`invalid_client` なら 401）。
 * - OP が宣言していないスコープと、クライアントが登録していないスコープを拒否する（`invalid_scope`）。
 * - `processBackchannelAuthenticationRequest()` でリクエストを検証し、`login_hint` で示されたユーザー宛ての保留中のレコードを保存する（失敗すると 400）。
 *
 * 成功すると、`auth_req_id`、`expires_in`、`interval` を 200 の JSON で返す。
 * それ以外の例外（ボディを読めないときを含む）には、500 の `server_error` を返す。
 * `auth_req_id` はトークンの取得に使う秘密の値なので、エラーも含めたすべての応答で、トークンレスポンスと同じくキャッシュを禁じる（RFC 6749 §5.1、§5.2）。
 *
 * @spec CIBA Core 1.0 §7
 * @spec RFC 6749 §5.1
 * @spec RFC 6749 §5.2
 */
async function backchannelAuthentication(deps: ProviderDependencies, request: Request): Promise<EndpointResponse> {
  try {
    // [parse-request] バックチャネル認証リクエストを解析する — CIBA Core 1.0 §7.1
    const { params, authorization } = parseBackchannelAuthenticationRequest(await backchannelAuthenticationRequestOf(request));

    // [authenticate-client] クライアントを認証する — CIBA Core 1.0 §7.1
    const client = await authenticateCibaClient(deps, params, authorization);

    // [validate-client-scope] 要求されたスコープを登録内容と照合する — RFC 7591 §2 / RFC 6749 §3.3
    validateCibaClientScope(params, client);

    // [create-request] login_hint のユーザーで保留リクエストを作る — CIBA Core 1.0 §7.1 - §7.3
    const cibaResponse = await createBackchannelAuthenticationRequest(deps, params, client);

    // [respond] auth_req_id で応答する（no-store） — CIBA Core 1.0 §7.3
    return respondBackchannelAuthentication(cibaResponse);
  } catch (error) {
    // [respond-error] OAuth のエラーレスポンスで応答する — CIBA Core 1.0 §13
    return respondBackchannelAuthenticationError(error);
  }
}
