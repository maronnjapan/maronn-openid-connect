/**
 * EXPERIMENTAL — Device Authorization Endpoint (RFC 8628 §3.1 / §3.2).
 *
 * Generated because the OP was created with `--enable device-authorization-grant`.
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable: it may change in a
 * breaking way between releases. Do not build production code on it without
 * pinning the version.
 *
 * The device (a TV app, a CLI, an IoT box) POSTs here — back channel,
 * client-authenticated — and receives a device_code it polls the token endpoint
 * with, plus a short user_code the End-User types into /device on another
 * device's browser.
 *
 * Each block of deviceAuthorization() calls one step of the endpoint
 * (_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/),
 * the same functions the pipelines of the other frameworks call, in the same
 * order: parse the request, authenticate the client, validate the grant and
 * the scope, issue the device_code and the user_code, and answer. A step that
 * throws ends in the [respond-error] block.
 *
 * The blocks take the dependencies of the request (deps) and the values the
 * mapper reads from the Request (the request.ts of the endpoint), and return
 * the response as a description; POST turns it into the Response (http.ts
 * toResponse()).
 *
 * NOTE (RFC 8628 §5.1): rate limiting the user_code guess surface is left to
 * the deployment layer (reverse proxy / platform). An in-process counter cannot
 * work across instances, so putting one here would give a false sense of
 * protection. The in-band defenses are the 20^8 user_code entropy, the short
 * TTL, and answering every failed match identically.
 */
import type { ProviderDependencies } from '../../_oidc-provider/dependencies';
import type { EndpointResponse } from '../../_oidc-provider/endpoints/response';
import { deviceAuthorizationRequestOf } from '../../_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/request';
import { authenticateDeviceClient } from '../../_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/authenticate-client';
import { issueDeviceCodes } from '../../_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/issue-device-code';
import { parseDeviceAuthorizationRequest } from '../../_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/parse-request';
import { respondDeviceAuthorizationError } from '../../_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/respond-error';
import { respondDeviceAuthorization } from '../../_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/respond';
import { validateDeviceAuthorizationRequest } from '../../_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/validate-request';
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
 * デバイス認可リクエストに、`deviceAuthorization()` の応答に CORS ヘッダーを付けて応答する。
 *
 * `POST /device_authorization` に、キャッシュを禁じた JSON（`device_code`、`user_code`、検証用の URI か、OAuth のエラーレスポンス）で応答する。
 * CORS ヘッダーは `clientCors` の設定に従う。
 * 署名鍵を読み込めないときは、ほかのエンドポイントと同じく 503 の `server_error` で応答する（`signingKeysUnavailable()`）。
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return withCors(request, clientCors, signingKeysUnavailable());
  return withCors(request, clientCors, toResponse(await deviceAuthorization(deps, request)));
}

/**
 * CORS のプリフライトに、ボディなしの 204 で応答する。
 *
 * 対象は `/device_authorization` で、応答には `clientCors` のヘッダー（許可するオリジン、メソッド、ヘッダー、キャッシュしてよい秒数）を付ける。
 */
export function OPTIONS(request: Request): Response {
  return corsPreflight(request, clientCors);
}

/**
 * デバイス認可リクエストを検証して保存し、デバイス認可レスポンスか OAuth のエラーレスポンスを返す。
 *
 * デバイス認可リクエストを次の順に処理し、どこかで失敗すれば OAuth のエラーレスポンスを返す。
 * - ボディが `application/x-www-form-urlencoded` で、同じパラメータが繰り返されていないことを確かめる（`invalid_request`）。
 * - クライアントを認証する（失敗したときのステータスは `TokenError` のもので、`invalid_client` なら 401）。
 * - グラントの登録とスコープを検証し、許可できない `offline_access` を取り除く（`unauthorized_client`、`invalid_request`、`invalid_scope`）。
 * - デバイスコードとユーザーコードを作り、保留中のレコードを保存する。
 *
 * 成功すると、`device_code`、`user_code`、`verification_uri`、`verification_uri_complete`、`expires_in`、`interval` を 200 の JSON で返す。
 * それ以外の例外（ボディを読めないときを含む）には、500 の `server_error` を返す。
 * RFC 8628 §3.2 にキャッシュの規則はないが、`device_code` はトークンの取得に使う秘密の値なので、エラーも含めたすべての応答で、トークンレスポンスと同じくキャッシュを禁じる（RFC 6749 §5.1、§5.2）。
 *
 * @spec RFC 8628 §3.1
 * @spec RFC 8628 §3.2
 * @spec RFC 6749 §5.1
 * @spec RFC 6749 §5.2
 */
async function deviceAuthorization(deps: ProviderDependencies, request: Request): Promise<EndpointResponse> {
  try {
    // [parse-request] デバイス認可リクエストを解析する — RFC 8628 §3.1
    const { params, authorization } = parseDeviceAuthorizationRequest(await deviceAuthorizationRequestOf(request));

    // [authenticate-client] クライアントを認証する — RFC 8628 §3.1 / RFC 6749 §3.2.1
    const client = await authenticateDeviceClient(deps, params, authorization);

    // [validate-request] 登録済みのグラントとスコープを検証する — RFC 8628 §3.1 / RFC 7591 §2 / OIDC Core 1.0 §11
    const scope = validateDeviceAuthorizationRequest(deps, params, client);

    // [issue-device-code] device_code と user_code を発行する — RFC 8628 §3.2 / §5.2
    const record = await issueDeviceCodes(deps, client, scope);

    // [respond] デバイス認可レスポンスで応答する（no-store） — RFC 8628 §3.2
    return respondDeviceAuthorization(deps, record);
  } catch (error) {
    // [respond-error] OAuth のエラーレスポンスで応答する — RFC 6749 §5.2
    return respondDeviceAuthorizationError(error);
  }
}
