/**
 * EXPERIMENTAL — OpenID Connect Client-Initiated Backchannel Authentication
 * (CIBA Core 1.0), poll mode.
 *
 * This endpoint was generated because the OP was created with `--enable ciba`.
 * It is backed by @maronn-openid-connect/experimental, whose API is NOT stable: it may
 * change in a breaking way between releases. Do not build production code on it
 * without pinning the version.
 *
 * The consumption device (a call-center console, a kiosk, a smart speaker
 * backend) POSTs here — back channel, client-authenticated — with a login_hint
 * naming the user, and receives an auth_req_id it polls the token endpoint
 * with. The user approves or denies on their own browser at /ciba. Each block
 * below calls one step (one box of
 * `maronn-oidc graph --detail steps --endpoint backchannel-authentication`).
 *
 * NOTE (CIBA §15): the login_hint is a user identifier and therefore PII.
 * Never log it, and never echo it in an error_description. Rate limiting the
 * endpoint as a whole is deliberately left to the deployment layer (reverse
 * proxy / platform): an in-process counter cannot work on runtimes without
 * shared memory between instances. The in-band defenses are mandatory client
 * authentication, the fixed unknown_user_id wording, and the per-subject
 * pending-request cap (cibaConfig in config.ts).
 *
 * With the mtls extension, the (feature: mtls) block before client
 * authentication compares the client certificate of the request with the
 * certificates of a client registered with self_signed_tls_client_auth, or
 * with the subject of a client registered with tls_client_auth, and
 * [authenticate-client] takes its result as the authentication of the client
 * (RFC 8705 §2.1 / §2.2).
 */
import { mtlsRequestOf } from '../../_oidc-provider/features/mtls/request';
import { authenticateMtlsCibaClient } from '../../_oidc-provider/features/mtls/steps/authenticate-mtls-ciba-client';
import { backchannelAuthenticationRequestOf } from '../../_oidc-provider/features/ciba/request';
import { authenticateCibaClient } from '../../_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/authenticate-client';
import { createBackchannelAuthenticationRequest } from '../../_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/create-request';
import { parseBackchannelAuthenticationRequest } from '../../_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/parse-request';
import { respondBackchannelAuthenticationError } from '../../_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/respond-error';
import { respondBackchannelAuthentication } from '../../_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/respond';
import { validateCibaClientScope } from '../../_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/validate-client-scope';
import type { ProviderDependencies } from '../../_oidc-provider/dependencies';
import type { EndpointResponse } from '../../_oidc-provider/endpoints/response';
import { clientCors, corsPreflight, signingKeysUnavailable, toResponse, withCors } from '../../_oidc-provider/http';
import { dependencies } from '../../_oidc-provider/provider';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * `POST /backchannel_authentication` に、`requestBackchannelAuthentication()` が返すレスポンスの記述から作ったレスポンスで応答する。
 *
 * 依存は `dependencies()`（`provider.ts`）でリクエストごとに組み立てる。
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 * どの応答にも、`clientCors` の CORS のヘッダーを付ける。
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return withCors(request, clientCors, signingKeysUnavailable());
  return withCors(request, clientCors, toResponse(await requestBackchannelAuthentication(deps, request)));
}

/**
 * CORS のプリフライトに、ボディなしの 204 で応答する。
 *
 * 対象は `/backchannel_authentication` で、応答には、`clientCors` のヘッダー（許可するオリジン、メソッド、ヘッダー、キャッシュしてよい秒数）を付ける。
 */
export function OPTIONS(request: Request): Response {
  return corsPreflight(request, clientCors);
}

/**
 * バックチャネル認証エンドポイントのステップを順に呼び、`auth_req_id` を返すレスポンスかエラーレスポンスの記述を返す。
 */
async function requestBackchannelAuthentication(deps: ProviderDependencies, request: Request): Promise<EndpointResponse> {
  try {
    // [parse-request] バックチャネル認証リクエストを解析する — CIBA Core 1.0 §7.1
    const { params, authorization } = parseBackchannelAuthenticationRequest(await backchannelAuthenticationRequestOf(request));

    // [authenticate-mtls-ciba-client] (feature: mtls) クライアント証明書でクライアントを認証する — RFC 8705 §2 / §2.1 / §2.2
    const mutualTls = await authenticateMtlsCibaClient(deps, mtlsRequestOf(request), params);

    // [authenticate-client] クライアントを認証する — CIBA Core 1.0 §7.1
    const client = await authenticateCibaClient(deps, params, authorization, mutualTls);

    // [validate-client-scope] 要求されたスコープを登録内容と照合する — RFC 7591 §2 / RFC 6749 §3.3
    validateCibaClientScope(params, client);

    // [create-request] login_hint のユーザーで保留リクエストを作る — CIBA Core 1.0 §7.1 - §7.3
    const cibaResponse = await createBackchannelAuthenticationRequest(deps, params, client);

    // [respond] auth_req_id で応答する（no-store） — CIBA Core 1.0 §7.3
    return respondBackchannelAuthentication(cibaResponse);
  } catch (error) {
    return respondBackchannelAuthenticationError(error);
  }
}
