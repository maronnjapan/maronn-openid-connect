/**
 * UserInfo Endpoint (OIDC Core 1.0 §5.3).
 *
 * The response format follows the client metadata userinfo_signed_response_alg:
 * a signed JWT (application/jwt, §5.3.2) when the client registered one,
 * JSON otherwise. Every answer — success and error — exposes or concerns PII,
 * so none may be cached (RFC 6750 §5.2 / OIDC Core 1.0 §16.4).
 *
 * Each block of userinfo() calls one step of the endpoint
 * (_oidc-provider/endpoints/userinfo/steps/, and the steps/ of a feature), the
 * same functions the pipelines of the other frameworks call, in the same
 * order: read the Bearer token, resolve and validate it, resolve the claims
 * it may see, build the response (JSON, or a signed JWT when the client
 * registered userinfo_signed_response_alg) and answer. A step that throws
 * ends in the [respond-error] block, which answers with the challenges of the
 * schemes the endpoint accepts.
 *
 * The blocks take the dependencies of the request (deps) and the values the
 * mappers read from the Request (endpoints/userinfo/request.ts, and the
 * request.ts of a feature), and return the response as a description; GET and
 * POST turn it into the Response (http.ts toResponse()), with the headers a
 * block put into responseHeaders. The body is read once, before the blocks,
 * because the Bearer block and the (feature: dpop) block both look at it.
 *
 * With the dpop extension, the (feature: dpop) block before the Bearer token
 * adds the DPoP challenge beside the Bearer one, rejects a token sent with
 * both schemes, and reads a token presented with the DPoP scheme and checks
 * its DPoP proof; the one after the token is resolved checks that the key the
 * token is bound to matches how it was presented (RFC 9449 §7.1 / §7.2). With
 * dpopNonceRequiredAtResourceServer, the first block gives every response
 * from then on to a request presented with the DPoP scheme a new nonce of the
 * protected resource (DPoP-Nonce) and rejects a proof without a nonce it
 * recently provided (use_dpop_nonce, RFC 9449 §9). The 500 for a nonce secret
 * shorter than 32 bytes carries no nonce.
 */
import type { ProviderDependencies } from '../_oidc-provider/dependencies';
import type { EndpointResponse, ResponseHeaders } from '../_oidc-provider/endpoints/response';
import { userInfoRequestOf } from '../_oidc-provider/endpoints/userinfo/request';
import { BEARER_CHALLENGE, type UserInfoChallenges } from '../_oidc-provider/endpoints/userinfo/response';
import { buildUserInfoResponse } from '../_oidc-provider/endpoints/userinfo/steps/build-response';
import { parseUserInfoRequest } from '../_oidc-provider/endpoints/userinfo/steps/parse-access-token';
import { resolveUserInfoToken } from '../_oidc-provider/endpoints/userinfo/steps/resolve-access-token';
import { resolveUserInfoResponseClaims } from '../_oidc-provider/endpoints/userinfo/steps/resolve-claims';
import { respondUserInfoError } from '../_oidc-provider/endpoints/userinfo/steps/respond-error';
import { respondUserInfo } from '../_oidc-provider/endpoints/userinfo/steps/respond';
import { dpopProofOf } from '../_oidc-provider/features/dpop/request';
import { readDpopUserInfoRequest } from '../_oidc-provider/features/dpop/steps/read-dpop-access-token';
import { verifyDpopUserInfoAccess } from '../_oidc-provider/features/dpop/steps/verify-dpop-access-token';
import {
  clientCors,
  corsPreflight,
  signingKeysUnavailable,
  toResponse,
  withCors,
} from '../_oidc-provider/http';
import { dependencies } from '../_oidc-provider/provider';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * UserInfo の GET リクエストに、`userinfo()` の応答に CORS ヘッダーを付けて応答する。
 *
 * 応答は、エンドユーザーのクレームか、受け付ける認証スキームのチャレンジ付きのエラーである（`respondToUserInfo()`）。
 * CORS ヘッダーは `clientCors` の設定に従う。
 */
export async function GET(request: Request): Promise<Response> {
  return withCors(request, clientCors, await respondToUserInfo(request));
}

/**
 * UserInfo の POST リクエストに、`userinfo()` の応答に CORS ヘッダーを付けて応答する。
 *
 * アクセストークンは、`Authorization` ヘッダーか、フォームの `access_token` フィールドで受け取る。
 * CORS ヘッダーは `clientCors` の設定に従う。
 */
export async function POST(request: Request): Promise<Response> {
  return withCors(request, clientCors, await respondToUserInfo(request));
}

/**
 * CORS のプリフライトに、ボディなしの 204 で応答する。
 *
 * 対象は `/userinfo` で、応答には `clientCors` のヘッダー（許可するオリジン、メソッド、ヘッダー、キャッシュしてよい秒数）を付ける。
 */
export function OPTIONS(request: Request): Response {
  return corsPreflight(request, clientCors);
}

/**
 * UserInfo リクエストを `userinfo()` で処理し、HTTP のレスポンスにして返す。
 *
 * ブロックが `responseHeaders` に入れたヘッダー（DPoP の機能の `DPoP-Nonce`）は、どの応答にも付ける。
 * 署名鍵を読み込めないときは、503 の `server_error` で応答する（`signingKeysUnavailable()`）。
 */
async function respondToUserInfo(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return signingKeysUnavailable();
  const responseHeaders: ResponseHeaders = {};
  return toResponse(await userinfo(deps, request, responseHeaders), responseHeaders);
}

/**
 * アクセストークンを検証し、開示できる UserInfo を JSON か署名付き JWT で返す。
 *
 * 返すクレームは、アクセストークンのスコープと `claims` パラメータに応じて決まる。
 * トークンのエラーには、受け付ける認証スキームの `WWW-Authenticate` チャレンジ（機能を有効にしなければ `Bearer`）を付ける。
 * - 401 の `invalid_token`: トークンがない、または登録されていない、期限切れ、このエンドポイント向けでない（`aud`）、サブジェクトのユーザーが見つからないとき。
 * - 403 の `insufficient_scope`: トークンが `openid` スコープを含まないとき。
 * - 400 の `invalid_request`: トークンを複数の方法で送ったとき。
 * 機能のブロックが拒否したリクエスト（dpop なら、DPoP proof を受け付けない 401 の `invalid_dpop_proof`、設定が保護されたリソースに nonce を求め、DPoP proof にその nonce が無い 401 の `use_dpop_nonce` など）にも、同じ形で応答する。
 * フォームの POST のボディを読めないときは、チャレンジを付けずに 400 の `invalid_request` で、それ以外の失敗（登録されたアルゴリズムの UserInfo の鍵がないときを含む）では 500 の `server_error` で応答する。
 * どのレスポンスもキャッシュさせない。
 * どのレスポンスにも付けるヘッダー（dpop の機能の `DPoP-Nonce`）は、ブロックが `responseHeaders` に入れる。
 *
 * @spec OIDC Core 1.0 §5.3
 */
async function userinfo(deps: ProviderDependencies, request: Request, responseHeaders: ResponseHeaders): Promise<EndpointResponse> {
  // 失敗の応答に並べるチャレンジ（`WWW-Authenticate`）。受け付ける認証スキームごとに一つで、機能を有効にしなければ Bearer だけである（RFC 6750 §3）。
  // 自分のスキームを受け付ける機能のブロックは、そのチャレンジを足し、リクエストがそのスキームでトークンを提示したら `scheme` を書き換える（RFC 9449 §7.2）。
  // どのステップが失敗しても `catch` で読めるよう、`try` の前で宣言する。
  const challenges: UserInfoChallenges = { offered: [BEARER_CHALLENGE], scheme: BEARER_CHALLENGE.scheme };
  // Bearer のブロックと機能のブロックが同じボディを見るので、ブロックの前で一度だけ読む。
  const userInfoRequest = await userInfoRequestOf(request);
  try {
    // [read-dpop-access-token] (feature: dpop) DPoP のチャレンジを並べ、DPoP スキームのアクセストークンを読んで DPoP proof を検証する — RFC 9449 §7.1 / §7.2 / §4.3 / §9
    const { dpopAccessToken, dpopJkt } = await readDpopUserInfoRequest(deps, userInfoRequest, dpopProofOf(request), challenges, responseHeaders);

    // [parse-access-token] Bearer トークンを読み取る — RFC 6750 §2.1 / §2.2
    // 機能のブロックが別のスキームのトークンを読んだ（`dpopAccessToken`）ときは、そのトークンを使う。
    const accessToken = dpopAccessToken ?? parseUserInfoRequest(userInfoRequest);

    // [resolve-access-token] アクセストークンを取得して検証する — OIDC Core 1.0 §5.3.1 / RFC 6750 §3.1 / RFC 9068 §4
    const tokenInfo = await resolveUserInfoToken(deps, accessToken);

    // [verify-dpop-access-token] (feature: dpop) トークンを束縛した鍵と提示の仕方を照らし合わせる — RFC 9449 §7.1 / §7.2
    verifyDpopUserInfoAccess(tokenInfo, dpopJkt);

    // [resolve-claims] トークンで開示できるクレームを決める — OIDC Core 1.0 §5.4 / §5.5
    const claims = await resolveUserInfoResponseClaims(deps, tokenInfo);

    // [build-response] レスポンスを組み立てる（JSON か署名付き JWT） — OIDC Core 1.0 §5.3.2
    const userInfoResponse = await buildUserInfoResponse(deps, tokenInfo, claims);

    // [respond] 応答する（no-store） — RFC 6750 §5.2
    return respondUserInfo(userInfoResponse);
  } catch (error) {
    // [respond-error] 受け付ける認証スキームのチャレンジで応答する — RFC 6750 §3 / RFC 9449 §7.2
    return respondUserInfoError(error, challenges);
  }
}
