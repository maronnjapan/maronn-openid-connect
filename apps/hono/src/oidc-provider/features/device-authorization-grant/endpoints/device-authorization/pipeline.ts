import { mtlsRequestOf } from '../../../mtls/request.js';
import { authenticateMtlsDeviceClient } from '../../../mtls/steps/authenticate-mtls-device-client.js';
import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderRequest,
  type ProviderResponse,
  type ProviderRoute,
} from '../../../../endpoints/handler.js';
import { deviceAuthorizationRequestOf } from '../../request.js';
import { authenticateDeviceClient } from './steps/authenticate-client.js';
import { issueDeviceCodes } from './steps/issue-device-code.js';
import { parseDeviceAuthorizationRequest } from './steps/parse-request.js';
import { respondDeviceAuthorizationError } from './steps/respond-error.js';
import { respondDeviceAuthorization } from './steps/respond.js';
import { validateDeviceAuthorizationRequest } from './steps/validate-request.js';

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
export const deviceAuthorizationRoute = {
  path: '/device_authorization',
  handlers: { POST: handleDeviceAuthorizationRequest },
  cors: 'protected',
} satisfies ProviderRoute;

/** デバイス認可リクエストを処理し、結果を HTTP レスポンスにして返す。 */
async function handleDeviceAuthorizationRequest({ deps, request }: EndpointInput): Promise<ProviderResponse> {
  return toResponse(await authorizeDevice(deps, request));
}

/**
 * デバイス認可エンドポイントのステップを順に呼び、デバイス認可レスポンスかエラーレスポンスの記述を返す。
 */
async function authorizeDevice(deps: ProviderDependencies, request: ProviderRequest): Promise<EndpointResponse> {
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
