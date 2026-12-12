/**
 * EXPERIMENTAL — Pushed Authorization Requests (RFC 9126).
 *
 * This endpoint was generated because the OP was created with `--enable par`.
 * It is backed by @maronn-openid-connect/experimental, whose API is NOT stable: it may
 * change in a breaking way between releases. Do not build production code on it
 * without pinning the version.
 *
 * The client POSTs the authorization request parameters here (back channel,
 * authenticated) and receives a short-lived `request_uri` reference that it
 * then passes to /authorize. Each block below calls one step (one box of
 * `maronn-oidc graph --detail steps --endpoint par`).
 *
 * With the dpop extension, the (feature: dpop) block after client
 * authentication rejects a pushed dpop_jkt that is not a JWK Thumbprint (400
 * invalid_request, with or without a DPoP header), checks the DPoP proof of a
 * request that has a DPoP header and pushes the request with its key as
 * dpop_jkt, so the code issued for the request_uri is bound to that key
 * (RFC 9449 §10.1). Without the block the pushed parameters are validated and
 * stored as they came. With dpopNonceRequiredAtAuthorizationServer, the
 * (feature: dpop) block before client authentication gives every response
 * from then on to a request with a DPoP header a new nonce of the
 * authorization server (DPoP-Nonce) and rejects a proof without a nonce it
 * recently provided (400 use_dpop_nonce), or a DPoP header that is not one
 * well-formed DPoP proof (400 invalid_dpop_proof). Two of those responses
 * carry no nonce: the 400 invalid_dpop_proof for a DPoP header with two
 * values, an empty value or whitespace, and the 500 for a nonce secret
 * shorter than 32 bytes.
 *
 * NOTE (RFC 9126 §2.3): request size limits (413) and rate limiting (429) are
 * deliberately left to the deployment layer (reverse proxy / platform), not
 * implemented here. This endpoint is unauthenticated until the client
 * credentials are checked, so put a rate limit in front of it in production.
 *
 * With the mtls extension, the (feature: mtls) block before client
 * authentication compares the client certificate of the request with the
 * certificates of a client registered with self_signed_tls_client_auth, or
 * with the subject of a client registered with tls_client_auth, and
 * [authenticate-client] takes its result as the authentication of the client
 * (RFC 8705 §2.1 / §2.2).
 */
import { bindPushedDpopKey } from '../../_oidc-provider/features/dpop/steps/bind-pushed-dpop-key';
import { dpopProofOf } from '../../_oidc-provider/features/dpop/request';
import { requirePushedDpopNonce } from '../../_oidc-provider/features/dpop/steps/require-pushed-dpop-nonce';
import { mtlsRequestOf } from '../../_oidc-provider/features/mtls/request';
import { authenticateMtlsPushingClient } from '../../_oidc-provider/features/mtls/steps/authenticate-mtls-pushing-client';
import { pushedAuthorizationRequestOf } from '../../_oidc-provider/features/par/request';
import { authenticatePushingClient } from '../../_oidc-provider/features/par/endpoints/par/steps/authenticate-client';
import { parsePushedAuthorizationRequest } from '../../_oidc-provider/features/par/endpoints/par/steps/parse-request';
import { respondParError } from '../../_oidc-provider/features/par/endpoints/par/steps/respond-error';
import { respondPar } from '../../_oidc-provider/features/par/endpoints/par/steps/respond';
import { storePushedRequest } from '../../_oidc-provider/features/par/endpoints/par/steps/store-request';
import { validatePushedRequest } from '../../_oidc-provider/features/par/endpoints/par/steps/validate-request';
import type { ProviderDependencies } from '../../_oidc-provider/dependencies';
import type { EndpointResponse, ResponseHeaders } from '../../_oidc-provider/endpoints/response';
import { clientCors, corsPreflight, signingKeysUnavailable, toResponse, withCors } from '../../_oidc-provider/http';
import { dependencies } from '../../_oidc-provider/provider';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * `POST /par` に、`pushAuthorizationRequest()` が返すレスポンスの記述から作ったレスポンスで応答する。
 *
 * 依存は `dependencies()`（`provider.ts`）でリクエストごとに組み立てる。
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 * どの応答にも、ステップが `responseHeaders` に書いたヘッダーと、`clientCors` の CORS のヘッダーを付ける。
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return withCors(request, clientCors, signingKeysUnavailable());
  const responseHeaders: ResponseHeaders = {};
  const response = await pushAuthorizationRequest(deps, request, responseHeaders);
  return withCors(request, clientCors, toResponse(response, responseHeaders));
}

/**
 * CORS のプリフライトに、ボディなしの 204 で応答する。
 *
 * 対象は `/par` で、応答には、`clientCors` のヘッダー（許可するオリジン、メソッド、ヘッダー、キャッシュしてよい秒数）を付ける。
 */
export function OPTIONS(request: Request): Response {
  return corsPreflight(request, clientCors);
}

/**
 * PAR エンドポイントのステップを順に呼び、`request_uri` を返す 201 のレスポンスかエラーレスポンスの記述を返す。
 *
 * `responseHeaders` は、どの応答にも付けるヘッダーをステップが書く入れ物である（機能のブロックが `DPoP-Nonce` を書く）。
 */
async function pushAuthorizationRequest(deps: ProviderDependencies, request: Request, responseHeaders: ResponseHeaders): Promise<EndpointResponse> {
  try {
    // [parse-request] プッシュされた認可リクエストを解析する — RFC 9126 §2.1 / RFC 6749 §3.1
    const { params, authorization } = parsePushedAuthorizationRequest(await pushedAuthorizationRequestOf(request));

    // [require-pushed-dpop-nonce] (feature: dpop) プッシュする DPoP proof に認可サーバーの nonce を求め、次の nonce を渡す — RFC 9449 §8 / §8.2 / §11.3
    const { dpopNonceRejection, dpopNonceCheckedAt } = await requirePushedDpopNonce(deps, dpopProofOf(request), responseHeaders);
    if (dpopNonceRejection) return dpopNonceRejection;

    // [authenticate-mtls-pushing-client] (feature: mtls) クライアント証明書でクライアントを認証する — RFC 8705 §2 / §2.1 / §2.2
    const mutualTls = await authenticateMtlsPushingClient(deps, mtlsRequestOf(request), params);

    // [authenticate-client] プッシュしたクライアントを認証する — RFC 9126 §2.1
    const { clientId, pushedParams } = await authenticatePushingClient(deps, params, authorization, mutualTls);

    // [bind-pushed-dpop-key] (feature: dpop) プッシュした認可リクエストを DPoP の鍵に束縛する — RFC 9449 §10.1
    const { dpopBoundParams, dpopRejection } = await bindPushedDpopKey(deps, dpopProofOf(request), pushedParams, dpopNonceCheckedAt);
    if (dpopRejection) return dpopRejection;

    // [validate-request] /authorize と同じ規則でリクエストを検証する — RFC 9126 §2.1
    await validatePushedRequest(deps, dpopBoundParams ?? pushedParams);

    // [store-request] 新しい request_uri でリクエストを保存する — RFC 9126 §2.2 / §7.1
    const parResponse = await storePushedRequest(deps, clientId, dpopBoundParams ?? pushedParams);

    // [respond] 201 で応答する（no-store） — RFC 9126 §2.2
    return respondPar(parResponse);
  } catch (error) {
    return respondParError(error);
  }
}
