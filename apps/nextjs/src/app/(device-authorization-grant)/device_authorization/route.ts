/**
 * EXPERIMENTAL — OAuth 2.0 Device Authorization Grant (RFC 8628).
 *
 * This endpoint was generated because the OP was created with
 * `--enable device-authorization-grant`.
 * It is backed by @maronn-openid-connect/experimental, whose API is NOT stable: it may
 * change in a breaking way between releases. Do not build production code on it
 * without pinning the version.
 *
 * The device (a TV app, a CLI, an IoT box) POSTs here — back channel,
 * client-authenticated — and receives a device_code it polls the token endpoint
 * with, plus a short user_code the end user types into /device on another
 * device's browser. Each block below calls one step (one box of
 * `maronn-oidc graph --detail steps --endpoint device-authorization`).
 *
 * NOTE (RFC 8628 §5.1): rate limiting the user_code guess surface is deliberately
 * left to the deployment layer (reverse proxy / platform), not implemented here.
 * An in-process counter cannot work on runtimes without shared memory between
 * instances (Cloudflare Workers and friends), so putting one here would give a
 * false sense of protection. The in-band defenses are the 20^8 user_code
 * entropy, the short TTL, and answering every failed match identically.
 *
 * With the mtls extension, the (feature: mtls) block before client
 * authentication compares the client certificate of the request with the
 * certificates of a client registered with self_signed_tls_client_auth, or
 * with the subject of a client registered with tls_client_auth, and
 * [authenticate-client] takes its result as the authentication of the client
 * (RFC 8705 §2.1 / §2.2).
 */
import { mtlsRequestOf } from '../../_oidc-provider/features/mtls/request';
import { authenticateMtlsDeviceClient } from '../../_oidc-provider/features/mtls/steps/authenticate-mtls-device-client';
import { deviceAuthorizationRequestOf } from '../../_oidc-provider/features/device-authorization-grant/request';
import { authenticateDeviceClient } from '../../_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/authenticate-client';
import { issueDeviceCodes } from '../../_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/issue-device-code';
import { parseDeviceAuthorizationRequest } from '../../_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/parse-request';
import { respondDeviceAuthorizationError } from '../../_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/respond-error';
import { respondDeviceAuthorization } from '../../_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/respond';
import { validateDeviceAuthorizationRequest } from '../../_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/validate-request';
import type { ProviderDependencies } from '../../_oidc-provider/dependencies';
import type { EndpointResponse } from '../../_oidc-provider/endpoints/response';
import { clientCors, corsPreflight, signingKeysUnavailable, toResponse, withCors } from '../../_oidc-provider/http';
import { dependencies } from '../../_oidc-provider/provider';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * `POST /device_authorization` に、`authorizeDevice()` が返すレスポンスの記述から作ったレスポンスで応答する。
 *
 * 依存は `dependencies()`（`provider.ts`）でリクエストごとに組み立てる。
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 * どの応答にも、`clientCors` の CORS のヘッダーを付ける。
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return withCors(request, clientCors, signingKeysUnavailable());
  return withCors(request, clientCors, toResponse(await authorizeDevice(deps, request)));
}

/**
 * CORS のプリフライトに、ボディなしの 204 で応答する。
 *
 * 対象は `/device_authorization` で、応答には、`clientCors` のヘッダー（許可するオリジン、メソッド、ヘッダー、キャッシュしてよい秒数）を付ける。
 */
export function OPTIONS(request: Request): Response {
  return corsPreflight(request, clientCors);
}

/**
 * デバイス認可エンドポイントのステップを順に呼び、デバイス認可レスポンスかエラーレスポンスの記述を返す。
 */
async function authorizeDevice(deps: ProviderDependencies, request: Request): Promise<EndpointResponse> {
  try {
    // [parse-request] デバイス認可リクエストを解析する — RFC 8628 §3.1
    const { params, authorization } = parseDeviceAuthorizationRequest(await deviceAuthorizationRequestOf(request));

    // [authenticate-mtls-device-client] (feature: mtls) クライアント証明書でクライアントを認証する — RFC 8705 §2 / §2.1 / §2.2
    const mutualTls = await authenticateMtlsDeviceClient(deps, mtlsRequestOf(request), params);

    // [authenticate-client] クライアントを認証する — RFC 8628 §3.1 / RFC 6749 §3.2.1
    const client = await authenticateDeviceClient(deps, params, authorization, mutualTls);

    // [validate-request] 登録済みのグラントとスコープを検証する — RFC 8628 §3.1 / RFC 7591 §2 / OIDC Core 1.0 §11
    const scope = validateDeviceAuthorizationRequest(deps, params, client);

    // [issue-device-code] device_code と user_code を発行する — RFC 8628 §3.2 / §5.2
    const record = await issueDeviceCodes(deps, client, scope);

    // [respond] デバイス認可レスポンスで応答する（no-store） — RFC 8628 §3.2
    return respondDeviceAuthorization(deps, record);
  } catch (error) {
    return respondDeviceAuthorizationError(error);
  }
}
