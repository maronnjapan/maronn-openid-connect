import { Hono } from 'hono';
import {
  dependenciesOf,
  sendResponse,
  type EndpointResponse,
  type ProviderDependencies,
  type ResponseHeaders,
} from '../../../../endpoints/handler.js';
import { dpopProofOf } from '../../../dpop/request.js';
import { bindPushedDpopKey } from '../../../dpop/steps/bind-pushed-dpop-key.js';
import { requirePushedDpopNonce } from '../../../dpop/steps/require-pushed-dpop-nonce.js';
import { pushedAuthorizationRequestOf } from './request.js';
import { authenticatePushingClient } from './steps/authenticate-client.js';
import { parsePushedAuthorizationRequest } from './steps/parse-request.js';
import { respondParError } from './steps/respond-error.js';
import { respondPar } from './steps/respond.js';
import { storePushedRequest } from './steps/store-request.js';
import { validatePushedRequest } from './steps/validate-request.js';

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
 * The blocks take the dependencies of the request (deps) and the values the
 * mappers read from the Web standard Request (request.ts, and request.ts of
 * the dpop feature), and return the response as a description; the route
 * turns it into the response of the router (endpoints/handler.ts), with the
 * headers a block put into responseHeaders.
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
 */
export const parApp = new Hono<{ Variables: Record<string, any> }>();

parApp.post('/', async (c) => {
  const responseHeaders: ResponseHeaders = {};
  return sendResponse(c, await pushAuthorizationRequest(dependenciesOf(c), c.req.raw, responseHeaders), responseHeaders);
});

/**
 * プッシュされた認可リクエストを処理し、`request_uri` の 201 か JSON のエラーレスポンスを返す。
 *
 * どのレスポンスにも付けるヘッダー（dpop の機能の `DPoP-Nonce`）は、ブロックが `responseHeaders` に入れる。
 * どのレスポンスもキャッシュさせない。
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
    return respondParError(error);
  }
}
