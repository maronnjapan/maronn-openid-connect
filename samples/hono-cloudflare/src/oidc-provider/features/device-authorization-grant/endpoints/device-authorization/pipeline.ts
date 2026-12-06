import { Hono } from 'hono';
import {
  dependenciesOf,
  sendResponse,
  type EndpointResponse,
  type ProviderDependencies,
} from '../../../../endpoints/handler.js';
import { deviceAuthorizationRequestOf } from './request.js';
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
 * The blocks take the dependencies of the request (deps) and the values the
 * mapper reads from the Web standard Request (request.ts), and return the
 * response as a description; the route turns it into the response of the
 * router (endpoints/handler.ts).
 *
 * NOTE (RFC 8628 §5.1): rate limiting the user_code guess surface is deliberately
 * left to the deployment layer (reverse proxy / platform), not implemented here.
 * An in-process counter cannot work on runtimes without shared memory between
 * instances (Cloudflare Workers and friends), so putting one here would give a
 * false sense of protection. The in-band defenses are the 20^8 user_code
 * entropy, the short TTL, and answering every failed match identically.
 */
export const deviceAuthorizationApp = new Hono<{ Variables: Record<string, any> }>();

deviceAuthorizationApp.post('/', async (c) => sendResponse(c, await deviceAuthorization(dependenciesOf(c), c.req.raw)));

/**
 * デバイス認可リクエストを処理し、デバイス認可レスポンスか OAuth のエラーレスポンスを返す。
 *
 * クライアントを認証し、グラントタイプの登録とスコープを検証してから、`device_code` と `user_code` を発行して保存する。
 * 200 のボディには、`device_code`、`user_code`、検証用の URI、有効期間、ポーリングの間隔を入れる。
 * どのレスポンスもキャッシュさせない。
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
    return respondDeviceAuthorizationError(error);
  }
}
