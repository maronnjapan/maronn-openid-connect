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
 * Each block of pushAuthorizationRequest() is one step of the endpoint
 * (endpoint.ts), as the steps of the Hono pipeline: parse the request,
 * authenticate the client, validate the parameters, store them under a new
 * request_uri and answer. [parse-request] answers its own 400s; a block after
 * it that throws ends in the [respond-error] block.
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
 * authorization server (DPoP-Nonce, which withCors puts on the answer) and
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
import {
  ParError,
  buildPushedAuthorizationResponse,
  createPushedAuthorizationRecord,
  rejectForbiddenParParams,
  resolveParClient,
  toParError,
  validatePushedAuthorizationParams,
} from '@maronn-openid-connect/experimental/par';
import { sanitizeErrorDescription } from '@maronn-openid-connect/core';
import { verifyPresentedClientCredential } from '../../_oidc-provider/client-auth';
import { assembledDependencies, clientResolver, config } from '../../_oidc-provider/provider';
import { parStore } from '../../_oidc-provider/features/par/store';
import {
  clientCors,
  corsPreflight,
  isFormUrlEncoded,
  uniqueParams,
  withCors,
} from '../../_oidc-provider/http';
import { parConfig } from '../../_oidc-provider/features/par/config';
import { bindPushedDpopKey, requirePushedDpopNonce } from '../../_oidc-provider/features/dpop/par';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * PAR の応答に CORS のヘッダーを付けて返す。
 *
 * `POST /par` のリクエストを `pushAuthorizationRequest()` で処理し、その応答（成功すれば `request_uri` を含む 201、失敗すれば OAuth のエラー）に `clientCors` のヘッダーを付けて返す。
 */
export async function POST(request: Request): Promise<Response> {
  return withCors(request, clientCors, await pushAuthorizationRequest(request));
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
 * 認可のパラメータを検証して保存し、201 で応答する。
 *
 * クライアントを認証し、プッシュされたパラメータを `/authorize` と同じ規則で検証して保存する。
 * 201 のボディには、`/authorize` に渡す `request_uri` とその有効期間（`expires_in`）を入れ、キャッシュを禁止して返す。
 * DPoP の機能があり、リクエストに `DPoP` ヘッダーがあれば、その鍵を `dpop_jkt` として保存するリクエストに入れる（RFC 9449 §10.1）。
 * DPoP の機能があり、設定が認可サーバーに DPoP の nonce を求めるときは、`DPoP` ヘッダーのあるリクエストには、リクエストを解析した後のどのレスポンスにも次の nonce（`DPoP-Nonce`）を付ける（RFC 9449 §8）。
 * そのときも、`DPoP` ヘッダーの値が二つあるか、空か、空白を含むリクエストへの 400 の `invalid_dpop_proof` と、nonce の秘密が 32 バイトより短いときの 500 には、nonce を付けない。
 *
 * 失敗したときは、キャッシュを禁止した OAuth のエラーの JSON で次のように応答する。
 * - ボディがフォームの形式でないとき、パラメータが繰り返されたとき、`request_uri` か `request` が含まれるときは、400 の `invalid_request`
 * - クライアントの認証に失敗したときは、`WWW-Authenticate` ヘッダーを付けた 401 の `invalid_client`
 * - パラメータが正しくないとき（`redirect_uri`、`scope`、PKCE など）は、`/authorize` と同じエラーの 400
 * - DPoP proof を受け付けないとき、`dpop_jkt` が DPoP proof の鍵と違うときは 400 の `invalid_dpop_proof`、`dpop_jkt` が JWK Thumbprint の形でないときは 400 の `invalid_request`、設定が認可サーバーに nonce を求め、DPoP proof に認可サーバーが最近発行した nonce が無いときは 400 の `use_dpop_nonce`（DPoP の機能）
 * - それ以外の失敗は、500 の `server_error`
 *
 * @spec RFC 9126 §2
 */
async function pushAuthorizationRequest(request: Request): Promise<Response> {
  // [parse-request] プッシュされた認可リクエストを解析する — RFC 9126 §2.1 / RFC 6749 §3.1
  // ボディが `application/x-www-form-urlencoded` でなければ、400 の `invalid_request` で応答する（RFC 9126 §2.1）。
  if (!isFormUrlEncoded(request)) {
    return parJson(
      { error: 'invalid_request', error_description: 'Pushed authorization requests must use application/x-www-form-urlencoded' },
      400,
    );
  }

  // 同じ名前のパラメータが繰り返されていれば、400 の `invalid_request` で応答する（RFC 6749 §3.1）。
  const { params, duplicateKey } = uniqueParams(new URLSearchParams(await request.text()));
  if (duplicateKey !== undefined) {
    return parJson(
      { error: 'invalid_request', error_description: `Parameter "${sanitizeErrorDescription(duplicateKey)}" must not be repeated` },
      400,
    );
  }

  try {
    // [require-pushed-dpop-nonce] (feature: dpop) プッシュする DPoP proof に認可サーバーの nonce を求め、次の nonce を渡す — RFC 9449 §8 / §8.2 / §11.3
    const dpopNonceRejection = await requirePushedDpopNonce(request);
    if (dpopNonceRejection) return dpopNonceRejection;

    // [authenticate-client] プッシュしたクライアントを認証する — RFC 9126 §2.1
    // 以下は、プッシュされた認可リクエストを処理するパイプラインである。
    // 各ステップは `@maronn-openid-connect/experimental/par` の独立した関数で、RFC 9126 §2.1 の順に呼ぶ。
    // 呼び出しを消せばその検証を外せ、ステップの間に独自の処理を挟むこともできる。

    // `request_uri` か `request` を含むリクエストを、`invalid_request` で拒否する。
    // `request_uri` はプッシュしてはならず（RFC 9126 §2.1 の MUST NOT）、`request` パラメータ（リクエストオブジェクトとの併用、RFC 9126 §3）にはこの生成された OP が対応していない。
    rejectForbiddenParParams(params);

    // トークンエンドポイントとまったく同じ規則で、クライアントを認証する（RFC 9126 §2.1）。
    // パブリッククライアントは認証情報を送らず、`client_id` だけを送る。
    // `resolveParClient()` がクライアントと認証方式を決め、提示された認証情報はほかのエンドポイントと同じ関数で確かめる（client-auth.ts）。
    // `private_key_jwt` のクライアントアサーションの `aud` には、このエンドポイントの URL か issuer を求める。
    const { client, presented } = await resolveParClient({
      params,
      authorizationHeader: request.headers.get('Authorization') ?? '',
      clientResolver,
    });
    try {
      await verifyPresentedClientCredential(assembledDependencies, client, presented, '/par');
    } catch (error) {
      throw toParError(error);
    }
    const clientId = presented.clientId;

    // `client_id` は認可リクエストの必須のパラメータなので（RFC 9126 §2.1）、検証と保存の前に、認証したクライアントの ID に置き換える。
    // 認証に使ったクライアントアサーション（`client_assertion_type` と `client_assertion`）は、保存するパラメータから除く。
    const { client_assertion_type: _assertionType, client_assertion: _assertion, ...requestParams } = params;
    const pushedParams = { ...requestParams, client_id: clientId };

    // [bind-pushed-dpop-key] (feature: dpop) プッシュした認可リクエストを DPoP の鍵に束縛する — RFC 9449 §10.1
    const { dpopBoundParams, dpopRejection } = await bindPushedDpopKey(request, pushedParams);
    if (dpopRejection) return dpopRejection;

    // [validate-request] /authorize と同じ規則でリクエストを検証する — RFC 9126 §2.1
    // パラメータを、認可エンドポイントと同じ規則で検証する（RFC 9126 §2.1）。
    // 登録されていない `redirect_uri` や不正な `scope` は、エンドユーザーが画面を見る前にここで拒否する。
    // PKCE を省いたリクエストを許すかどうかと、`scope` に `openid` を求めるかどうかは、認可エンドポイントと同じ設定に従う。
    await validatePushedAuthorizationParams(dpopBoundParams ?? pushedParams, clientResolver, {
      allowNonPkceAuthorizationCodeFlow: config.allowNonPkceAuthorizationCodeFlow,
      requireOpenIdScope: config.requireOpenIdScope,
    });

    // [store-request] 新しい request_uri でリクエストを保存する — RFC 9126 §2.2 / §7.1
    // 暗号論的な乱数で参照値を作り、その参照値でリクエストを保存する（RFC 9126 §2.2、§7.1）。
    // クライアントの認証情報は保存しない。
    const record = await createPushedAuthorizationRecord({
      clientId,
      params: dpopBoundParams ?? pushedParams,
      store: parStore,
      expiresInSeconds: parConfig.expiresInSeconds,
    });
    const parResponse = buildPushedAuthorizationResponse(record);

    // プッシュされたパラメータそのものは、ログに出さない。
    // `login_hint` などの個人情報を含むことがあり、`Authorization` ヘッダーには `client_secret` が含まれる。

    // [respond] 201 で応答する（no-store） — RFC 9126 §2.2
    // `request_uri` と `expires_in` を、キャッシュを禁止した JSON の 201 で返す（RFC 9126 §2.2）。
    return parJson({ request_uri: parResponse.requestUri, expires_in: parResponse.expiresIn }, 201);
  } catch (error) {
    // [respond-error] OAuth のエラーレスポンスで応答する — RFC 9126 §2.3
    if (error instanceof ParError) {
      // `ParError` はトークンエンドポイントと同じ形の JSON のエラーで返し、リダイレクトはしない（RFC 9126 §2.3）。
      return parJson(
        { error: error.code, error_description: error.errorDescription },
        error.statusCode,
        error.wwwAuthenticate,
      );
    }
    return parJson({ error: 'server_error' }, 500);
  }
}

/**
 * キャッシュを禁止した JSON のレスポンスを返す。
 *
 * PAR のレスポンスはどれも、キャッシュさせてはならない JSON である（RFC 9126 §2.2、§2.3）。
 * `Cache-Control: no-cache, no-store` と `Pragma: no-cache` を付け、`wwwAuthenticate` を渡したときは `WWW-Authenticate` ヘッダーにも設定する。
 *
 * @spec RFC 9126 §2.2
 * @spec RFC 9126 §2.3
 */
function parJson(body: unknown, status: number, wwwAuthenticate?: string): Response {
  const headers = new Headers({ 'Cache-Control': 'no-cache, no-store', Pragma: 'no-cache' });
  if (wwwAuthenticate) headers.set('WWW-Authenticate', wwwAuthenticate);
  return Response.json(body, { status, headers });
}
