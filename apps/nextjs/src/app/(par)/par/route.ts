/**
 * EXPERIMENTAL — Pushed Authorization Request Endpoint (RFC 9126 §2).
 *
 * Generated because the OP was created with `--enable par`. Backed by
 * @maronn-openid-connect/experimental, whose API is NOT stable: it may change in a breaking
 * way between releases. Do not build production code on it without pinning the
 * version.
 *
 * The client POSTs the authorization request parameters here (back channel,
 * authenticated) and receives a short-lived request_uri that it then passes to
 * /authorize.
 *
 * Each block of pushAuthorizationRequest() calls one step of the endpoint
 * (_oidc-provider/features/par/endpoints/par/steps/), the same functions the
 * pipelines of the other frameworks call, in the same order: parse the
 * request, authenticate the client, validate the parameters, store them under
 * a new request_uri and answer. A step that throws ends in the
 * [respond-error] block.
 *
 * The blocks take the dependencies of the request (deps) and the values the
 * mappers read from the Request (the request.ts of the endpoint, and the
 * request.ts of the dpop feature), and return the response as a description;
 * POST turns it into the Response (http.ts toResponse()), with the headers a
 * block put into responseHeaders.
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
 * authorization server (DPoP-Nonce, which it puts into responseHeaders) and
 * rejects a proof without a nonce it recently provided (400 use_dpop_nonce),
 * or a DPoP header that is not one well-formed DPoP proof (400
 * invalid_dpop_proof). Two of those responses carry no nonce: the 400
 * invalid_dpop_proof for a DPoP header with two values, an empty value or
 * whitespace, and the 500 for a nonce secret shorter than 32 bytes.
 *
 * NOTE (RFC 9126 §2.3): request size limits (413) and rate limiting (429) are
 * left to the deployment layer (reverse proxy / platform). This endpoint is
 * unauthenticated until the client credentials are checked, so put a rate
 * limit in front of it in production.
 */
import type { ProviderDependencies } from '../../_oidc-provider/dependencies';
import type { EndpointResponse, ResponseHeaders } from '../../_oidc-provider/endpoints/response';
import { dpopProofOf } from '../../_oidc-provider/features/dpop/request';
import { bindPushedDpopKey } from '../../_oidc-provider/features/dpop/steps/bind-pushed-dpop-key';
import { requirePushedDpopNonce } from '../../_oidc-provider/features/dpop/steps/require-pushed-dpop-nonce';
import { pushedAuthorizationRequestOf } from '../../_oidc-provider/features/par/endpoints/par/request';
import { authenticatePushingClient } from '../../_oidc-provider/features/par/endpoints/par/steps/authenticate-client';
import { parsePushedAuthorizationRequest } from '../../_oidc-provider/features/par/endpoints/par/steps/parse-request';
import { respondParError } from '../../_oidc-provider/features/par/endpoints/par/steps/respond-error';
import { respondPar } from '../../_oidc-provider/features/par/endpoints/par/steps/respond';
import { storePushedRequest } from '../../_oidc-provider/features/par/endpoints/par/steps/store-request';
import { validatePushedRequest } from '../../_oidc-provider/features/par/endpoints/par/steps/validate-request';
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
 * プッシュされた認可リクエストに、`pushAuthorizationRequest()` の応答に CORS のヘッダーを付けて応答する。
 *
 * `POST /par` のリクエストに、成功すれば `request_uri` を含む 201、失敗すれば JSON のエラーで応答する。
 * ブロックが `responseHeaders` に入れたヘッダー（dpop の機能の `DPoP-Nonce`）は、どの応答にも付ける。
 * CORS のヘッダーは `clientCors` の設定に従う。
 * 署名鍵を読み込めないときは、ほかのエンドポイントと同じく 503 の `server_error` で応答する（`signingKeysUnavailable()`）。
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return withCors(request, clientCors, signingKeysUnavailable());
  const responseHeaders: ResponseHeaders = {};
  const response = await pushAuthorizationRequest(deps, request, responseHeaders);
  return withCors(request, clientCors, toResponse(response, responseHeaders));
}

/**
 * CORS のプリフライトに、ボディなしの 204 で応答する。
 *
 * 対象は `/par` で、応答には `clientCors` のヘッダー（許可するオリジン、メソッド、ヘッダー、キャッシュしてよい秒数）を付ける。
 */
export function OPTIONS(request: Request): Response {
  return corsPreflight(request, clientCors);
}

/**
 * 認可のパラメータを検証して保存し、201 の記述を返す。
 *
 * クライアントを認証し、プッシュされたパラメータを `/authorize` と同じ規則で検証して保存する。
 * 201 のボディには、`/authorize` に渡す `request_uri` とその有効期間（`expires_in`）を入れる。
 * DPoP の機能があり、リクエストに `DPoP` ヘッダーがあれば、その鍵を `dpop_jkt` として保存するリクエストに入れる（RFC 9449 §10.1）。
 * DPoP の機能があり、設定が認可サーバーに DPoP の nonce を求めるときは、`DPoP` ヘッダーのあるリクエストには、リクエストを解析した後のどのレスポンスにも付ける次の nonce（`DPoP-Nonce`）を `responseHeaders` に入れる（RFC 9449 §8）。
 * そのときも、`DPoP` ヘッダーの値が二つあるか、空か、空白を含むリクエストへの 400 の `invalid_dpop_proof` と、nonce の秘密が 32 バイトより短いときの 500 には、nonce を付けない。
 *
 * 失敗したときは、JSON のエラーで次のように応答する。
 * - ボディがフォームの形式でないとき、パラメータが繰り返されたとき、`request_uri` か `request` が含まれるときは、400 の `invalid_request`
 * - クライアントの認証に失敗したときは、`WWW-Authenticate` ヘッダーを付けた 401 の `invalid_client`
 * - パラメータが正しくないとき（`redirect_uri`、`scope`、PKCE など）は、`/authorize` と同じエラーの 400
 * - DPoP proof を受け付けないとき、`dpop_jkt` が DPoP proof の鍵と違うときは 400 の `invalid_dpop_proof`、`dpop_jkt` が JWK Thumbprint の形でないときは 400 の `invalid_request`、設定が認可サーバーに nonce を求め、DPoP proof に認可サーバーが最近発行した nonce が無いときは 400 の `use_dpop_nonce`（DPoP の機能）
 * - それ以外の失敗は、500 の `server_error`（ボディを読めないときを含む）
 * どのレスポンスもキャッシュさせない（`Cache-Control: no-cache, no-store`）。
 *
 * @spec RFC 9126 §2
 */
async function pushAuthorizationRequest(deps: ProviderDependencies, request: Request, responseHeaders: ResponseHeaders): Promise<EndpointResponse> {
  try {
    // [parse-request] プッシュされた認可リクエストを解析する — RFC 9126 §2.1 / RFC 6749 §3.1
    const { params, authorization } = parsePushedAuthorizationRequest(await pushedAuthorizationRequestOf(request));

    // [require-pushed-dpop-nonce] (feature: dpop) プッシュする DPoP proof に認可サーバーの nonce を求め、次の nonce を渡す — RFC 9449 §8 / §8.2 / §11.3
    const { dpopNonceCheckedAt, dpopNonceRejection } = await requirePushedDpopNonce(deps, dpopProofOf(request), responseHeaders);
    if (dpopNonceRejection) return dpopNonceRejection;

    // [authenticate-client] プッシュしたクライアントを認証する — RFC 9126 §2.1
    const { clientId, pushedParams } = await authenticatePushingClient(deps, params, authorization);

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
    // [respond-error] OAuth のエラーレスポンスで応答する — RFC 9126 §2.3
    return respondParError(error);
  }
}
