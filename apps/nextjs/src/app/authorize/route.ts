/**
 * Authorization Endpoint (OIDC Core 1.0 §3.1.2).
 *
 * The browser's entry into the flow, so every answer is a redirect or a page:
 * back to the client with the authorization response (a redirect, or the form
 * a form_post response is posted from), on to the login or consent screen,
 * or — for an error that must not go back to the client — to the OP's own
 * error page (app/oidc-error).
 *
 * Each block of authorize() calls one step of the endpoint
 * (_oidc-provider/endpoints/authorize/steps/, and the steps/ of a feature),
 * the same functions the pipelines of the other frameworks call, in the same
 * order: parse the request, resolve the client and the redirect_uri,
 * validate the parameters, create the transaction and verify id_token_hint,
 * then try prompt=none and SSO, and continue to the login screen when
 * neither answers. Delete a block to drop that step, or insert your own logic
 * between two blocks. A block whose marker names a feature belongs to that
 * feature, and its step is in _oidc-provider/features/<id>/. A step that
 * throws ends in the [respond-error] block.
 *
 * The blocks take the dependencies of the request (deps), the values the
 * mappers read from the Request (endpoints/authorize/request.ts) and the
 * functions of the app that take the Request (edge of provider.ts, which
 * looks the OP session up by more than the Cookie header when the app adds
 * values), and return what the endpoint decided (AuthorizationOutcome).
 * respond() turns it into the Response.
 */
import { buildTransactionPath } from '@maronn-openid-connect/core';
import type { ProviderDependencies } from '../_oidc-provider/dependencies';
import type { ProviderEdge } from '../_oidc-provider/edge';
import type { AuthorizationOutcome } from '../_oidc-provider/endpoints/authorize/outcome';
import { authorizationHttpRequestOf, sessionRequestInputOf } from '../_oidc-provider/endpoints/authorize/request';
import type { AuthorizationResponseMode } from '../_oidc-provider/endpoints/authorize/response-mode';
import { completePromptNoneRequest } from '../_oidc-provider/endpoints/authorize/steps/authenticate-silently';
import { continueToLogin } from '../_oidc-provider/endpoints/authorize/steps/continue-to-login';
import { createAuthorizationTransaction } from '../_oidc-provider/endpoints/authorize/steps/create-transaction';
import { issueAuthorizationCodeResponse } from '../_oidc-provider/endpoints/authorize/steps/issue-authorization-code';
import { parseAuthorizationRequest } from '../_oidc-provider/endpoints/authorize/steps/parse-request';
import { resolveAuthorizationClient } from '../_oidc-provider/endpoints/authorize/steps/resolve-client';
import { resolveRedirectTarget } from '../_oidc-provider/endpoints/authorize/steps/resolve-redirect-uri';
import { authorizationErrorOutcome } from '../_oidc-provider/endpoints/authorize/steps/respond-error';
import { reuseExistingSession } from '../_oidc-provider/endpoints/authorize/steps/reuse-session';
import { rejectCombinedPromptNone } from '../_oidc-provider/endpoints/authorize/steps/validate-prompt-combination';
import { validateAuthorizationRequestParams } from '../_oidc-provider/endpoints/authorize/steps/validate-request';
import { verifyIdTokenHint } from '../_oidc-provider/endpoints/authorize/steps/verify-id-token-hint';
import { validateDpopJktParameter } from '../_oidc-provider/features/dpop/steps/validate-dpop-jkt';
import { resolveFormPostResponseContext } from '../_oidc-provider/features/form-post-response-mode/steps/resolve-form-post-response-mode';
import { validateHybridRequest } from '../_oidc-provider/features/hybrid-flow/steps/validate-hybrid-request';
import { resolveFragmentResponseContext } from '../_oidc-provider/features/implicit-flow/steps/resolve-fragment-response-mode';
import { validateImplicitRequest } from '../_oidc-provider/features/implicit-flow/steps/validate-implicit-request';
import { resolveJarmResponseContext } from '../_oidc-provider/features/jarm/steps/resolve-jarm-response-mode';
import { resolvePushedAuthorizationRequest } from '../_oidc-provider/features/par/steps/resolve-pushed-request';
import { fetchRequestUri } from '../_oidc-provider/features/request-object/steps/fetch-request-uri';
import { resolveRequestObject } from '../_oidc-provider/features/request-object/steps/resolve-request-object';
import { redirectToErrorPage, redirectWithCookies, respondToClient, signingKeysUnavailable } from '../_oidc-provider/http';
import { dependencies, edge } from '../_oidc-provider/provider';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * クエリから読んだパラメータで認可リクエストに応答する。
 *
 * 認可エンドポイントは `GET` に対応する必要がある（OIDC Core 1.0 §3.1.2.1）。
 *
 * @spec OIDC Core 1.0 §3.1.2.1
 */
export async function GET(request: Request): Promise<Response> {
  return handleAuthorizationRequest(request);
}

/**
 * ボディから読んだパラメータで認可リクエストに応答する。
 *
 * 認可エンドポイントは `POST` にも対応し、ボディを `application/x-www-form-urlencoded` で受け取る（OIDC Core 1.0 §3.1.2.1、§13.2）。
 * `Content-Type` が `application/x-www-form-urlencoded` でなければ、400 の JSON で `invalid_request` を返す。
 *
 * @spec OIDC Core 1.0 §3.1.2.1
 * @spec OIDC Core 1.0 §13.2
 */
export async function POST(request: Request): Promise<Response> {
  return handleAuthorizationRequest(request);
}

/**
 * 認可リクエストを処理し、結果を HTTP レスポンスにして返す。
 *
 * 署名鍵を読み込めないときは、リクエストを読まずに 503 の `server_error` で応答する（`signingKeysUnavailable()`）。
 * `authorize()` には、リクエストの依存、Web 標準の `Request`、縁だけが使う値（ログイン中のセッションを探す値を取り出すアプリの関数。provider.ts の `edge`）を渡す。
 */
async function handleAuthorizationRequest(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return signingKeysUnavailable();
  return respond(request, deps, await authorize(deps, request, edge));
}

/**
 * ステップを順に実行し、認可リクエストの処理結果を返す。
 *
 * 各ブロックは一つのステップ（`maronn-oidc graph --detail steps --endpoint authorize` の箱一つ）を呼ぶ。
 * リクエストを解析し、クライアントと `redirect_uri` を特定し、パラメータを検証し、トランザクションを作り、`id_token_hint` を検証してから、`prompt=none` と SSO を試し、どちらにも当たらなければログイン画面へ移る。
 * 目印の行に機能の名前があるブロックはその機能のもので、そのステップは `_oidc-provider/features/<id>/` にある。
 *
 * 返す結果は、クライアントへの認可レスポンス、ログイン画面か同意画面へ移ること、OP で応答するエラーのどれかである。
 * この関数は `Response` を作らず、`respond()` が結果を HTTP のレスポンスにする。
 * ブロックは、リクエストの値を `request.ts` のマッパーで取り出してステップに渡す。
 * ログイン中のセッションを探す値は、`edge` のアプリの関数でも取り出す。
 * ステップが例外を投げると、`authorizationErrorOutcome()` がそれを結果に変える。
 *
 * @spec OIDC Core 1.0 §3.1.2
 */
async function authorize(deps: ProviderDependencies, request: Request, edge: ProviderEdge): Promise<AuthorizationOutcome> {
  // リクエストが求めたレスポンスモードのうち、機能が応答するもの（JARM、`form_post`、インプリシットフローとハイブリッドフローのフラグメント）を入れる。
  // `redirect_uri` を確かめた後、リクエストの `response_mode` か `response_type` に応答する機能のブロックのうち、最初のものが設定する（どのブロックも、まだ設定されていないときだけ代入する）。
  // `undefined` なら、パラメータをクエリに付ける通常の認可レスポンスで返す。
  // `catch` でもリクエストが求めたモードでエラーを返せるよう、`try` の前で宣言する。
  let responseMode: AuthorizationResponseMode | undefined;
  try {
    // 成功もエラーも、すべての認可レスポンスに付ける発行者の識別子を取り出す（RFC 9207 §2）。
    // クライアントは、この値でレスポンスを作った発行者を確かめられる。
    const issuer: string = deps.config.issuer;

    // [parse-request] 認可リクエストを解析する — OIDC Core 1.0 §3.1.2.1 / §13.2
    const parsed = parseAuthorizationRequest(await authorizationHttpRequestOf(request));
    if ('kind' in parsed) return parsed;
    let params = parsed.params;

    // [resolve-pushed-request] (feature: par) プッシュされた request_uri を展開する — RFC 9126 §4 / §5
    params = await resolvePushedAuthorizationRequest(deps, params);

    // [resolve-client] クライアントを特定する — OAuth 2.1 §4.1.2.1 / RFC 8252 §8
    const client = await resolveAuthorizationClient(deps, params);

    // [fetch-request-uri] (feature: request-object) request_uri からリクエストオブジェクトを取得する — OIDC Core 1.0 §6.2
    params = await fetchRequestUri(deps, params, client);

    // [resolve-request-object] (feature: request-object) リクエストオブジェクトを検証し、その値で上書きする — OIDC Core 1.0 §6.1
    const { effectiveParams, requestObjectClaims } = await resolveRequestObject(deps, params, client);

    // [resolve-redirect-uri] redirect_uri を確定し、エラーの返し先を決める — OIDC Core 1.0 §3.1.2.1 / RFC 6749 §4.1.2.1
    const { redirectUri, state } = resolveRedirectTarget(effectiveParams ?? params, client);

    // [resolve-jarm-response-mode] (feature: jarm) response_mode=query.jwt を解釈する — JARM §2.3 / §3
    responseMode ??= resolveJarmResponseContext(deps, effectiveParams ?? params, client, redirectUri, state, issuer);

    // [resolve-form-post-response-mode] (feature: form-post-response-mode) response_mode=form_post を解釈する — OAuth 2.0 Form Post Response Mode §2
    responseMode ??= resolveFormPostResponseContext(effectiveParams ?? params, issuer);

    // [resolve-fragment-response-mode] (feature: implicit-flow) インプリシットフローをフラグメントで返す — OAuth 2.0 Multiple Response Type Encoding Practices §2.1 / §3 / §5
    responseMode ??= resolveFragmentResponseContext(effectiveParams ?? params, issuer);

    // [validate-request] リクエストのパラメータを検証する — OIDC Core 1.0 §3.1.2.1-§3.1.2.2 / OAuth 2.1 §4.1.1 / §7.5
    const validatedRequest = await validateAuthorizationRequestParams(deps, { params, effectiveParams, requestObjectClaims, client, redirectUri, state });

    // [validate-implicit-request] (feature: implicit-flow) インプリシットフローのリクエストを検証する — OIDC Core 1.0 §3.2.2.1 / OAuth 2.0 Multiple Response Type Encoding Practices §3 / §5
    validateImplicitRequest(validatedRequest, effectiveParams ?? params, client, responseMode);

    // [validate-hybrid-request] (feature: hybrid-flow) ハイブリッドフローのリクエストを検証する — OIDC Core 1.0 §3.3.2.1 / §3.3.2.11 / OAuth 2.0 Multiple Response Type Encoding Practices §5
    validateHybridRequest(validatedRequest, effectiveParams ?? params, responseMode);

    // [validate-dpop-jkt] (feature: dpop) 認可コードを束縛する鍵（dpop_jkt）を確かめる — RFC 9449 §10
    const codeConfirmation = validateDpopJktParameter(validatedRequest, effectiveParams ?? params, requestObjectClaims);

    // [create-transaction] 認可トランザクションを作って保存する — OIDC Core 1.0 §3.1.2.3
    const { transactionId, transaction, transactionTtlSeconds } = await createAuthorizationTransaction(deps, validatedRequest, responseMode, codeConfirmation);

    // [validate-prompt-combination] ほかの値と併用された prompt=none を拒否する — OIDC Core 1.0 §3.1.2.1
    // `prompt` は空白で区切った値の並びなので、空白で分けて配列にする（OIDC Core 1.0 §3.1.2.1）。
    const promptValues = transaction.prompt?.trim().split(/\s+/).filter(Boolean) ?? [];
    const promptCombinationError = await rejectCombinedPromptNone(deps, promptValues, transactionId, transaction, issuer, responseMode);
    if (promptCombinationError) return promptCombinationError;

    // [verify-id-token-hint] id_token_hint を検証する — OIDC Core 1.0 §3.1.2.1
    const hint = await verifyIdTokenHint(deps, transactionId, transaction, issuer, responseMode);
    if ('kind' in hint) return hint;
    const { verifiedHintSubject } = hint;

    // [authenticate-silently] prompt=none: 画面を出さずに認証する — OIDC Core 1.0 §3.1.2.1
    const silent = await completePromptNoneRequest(deps, { promptValues, transactionId, transaction, verifiedHintSubject, issuer, responseMode }, sessionRequestInputOf(request, edge));
    if (silent !== undefined) {
      if ('kind' in silent) return silent;
      // 発行を `await` で待ってから返す（SSO のブロックも同じ）。
      // `await` せずに Promise を返すと、発行の失敗が `catch` に届かず、エラーの認可レスポンスにならない。
      return await issueAuthorizationCodeResponse(deps, { transactionId, transaction, session: silent.session, issuer, responseMode });
    }

    // [reuse-session] SSO: 有効な OP のセッションを再利用する — OIDC Core 1.0 §3.1.2.3
    const sso = await reuseExistingSession(deps, { promptValues, transactionId, transaction, transactionTtlSeconds, verifiedHintSubject }, sessionRequestInputOf(request, edge));
    if (sso !== undefined) {
      if ('kind' in sso) return sso;
      return await issueAuthorizationCodeResponse(deps, { transactionId, transaction, session: sso.session, issuer, responseMode });
    }

    // [continue-to-login] ログイン画面へ進む — OIDC Core 1.0 §3.1.2.3
    return continueToLogin(transactionId, transactionTtlSeconds);
  } catch (error) {
    // [respond-error] 失敗をリダイレクトか OP 上のエラーに振り分ける — OIDC Core 1.0 §3.1.2.6 / §3.1.2.2
    return authorizationErrorOutcome(deps, error, responseMode);
  }
}

/**
 * OP の画面（`/login` か `/consent`）の URL を返す。
 *
 * URL にはトランザクションのランダムな ID を入れる。
 * 画面は、その ID がトランザクションの Cookie の値と一致しなければ、リクエストを拒否する。
 *
 * URL はリクエストの URL ではなく `config.issuer` から作る。
 * 実行環境によってはリクエストの URL を `Host` ヘッダーから求めるので、リクエストの URL から作ると、送信者がリダイレクト先のオリジンを選べてしまう（RFC 9700 §2.1 は、信頼できる URI にだけリダイレクトするよう求めている）。
 * OP 自身を指す URL は、公開している `issuer` を基準にする（OIDC Discovery 1.0 §3）。
 * 画面のパスは絶対パスなので、`issuer` がパスを含んでいても、使うのはそのオリジンだけである。
 */
function screenUrl(deps: ProviderDependencies, path: '/login' | '/consent', transactionId: string): URL {
  return new URL(buildTransactionPath(path, transactionId), deps.config.issuer);
}

/**
 * 認可リクエストの処理結果を HTTP レスポンスにして返す。
 *
 * 結果の種類（`outcome.kind`）ごとに、次のように応答する。
 * - `bad_request`: 400 の JSON で OAuth のエラーレスポンスを返す。
 * - `authorization_response`: 認可レスポンスでクライアントに応答する（302 のリダイレクトか、`form_post` のフォーム）。
 * - `login` と `consent`: 結果に入っているトランザクションの Cookie を付けて、ログイン画面か同意画面へ 302 でリダイレクトする。
 * - `error`: `Accept` ヘッダーが `application/json` を含めば 400 の JSON で応答し、そうでなければ OP のエラー画面（`app/oidc-error`）へ 303 でリダイレクトする。
 * - それ以外（`server_error`）: 500 の JSON で `server_error` を返す。
 */
function respond(request: Request, deps: ProviderDependencies, outcome: AuthorizationOutcome): Response {
  if (outcome.kind === 'bad_request') {
    // リクエストの形式の誤り（`POST` の `Content-Type` の誤り、パラメータの重複、`client_id` の欠落）には、400 の JSON で OAuth のエラーレスポンスを返す。
    // まだトランザクションが無く、画面に表示するものが無いためである。
    return Response.json({ error: outcome.error, error_description: outcome.errorDescription }, { status: 400 });
  }
  if (outcome.kind === 'authorization_response') {
    // 認可コードかリダイレクトできるエラーを、リクエストが求めたレスポンスモードでクライアントへ返す。
    return respondToClient(outcome.response);
  }
  if (outcome.kind === 'login') {
    return redirectWithCookies(screenUrl(deps, '/login', outcome.transactionId), outcome.cookies, 302);
  }
  if (outcome.kind === 'consent') {
    return redirectWithCookies(screenUrl(deps, '/consent', outcome.transactionId), outcome.cookies, 302);
  }
  if (outcome.kind === 'error') {
    // リダイレクトできないエラー（未知の `client_id`、登録されていない `redirect_uri`、フラグメントを含む `redirect_uri`、対応するリクエストが見つからない `request_uri`）は、クライアントへ返さず OP で応答する（OIDC Core 1.0 §3.1.2.2）。
    // `Accept` ヘッダーで JSON を求めるプログラムの呼び出し元には 400 の JSON で OAuth のエラーレスポンスを返し、ブラウザは OP のエラー画面へ 303 でリダイレクトする。
    // OIDF の適合性テストの `oidcc-ensure-registered-redirect-uri` は、このエラー画面のスクリーンショットを撮る。
    if ((request.headers.get('Accept') ?? '').includes('application/json')) {
      return Response.json({ error: outcome.error, error_description: outcome.errorDescription }, { status: 400 });
    }
    return redirectToErrorPage(outcome.error, outcome.errorDescription);
  }
  return Response.json({ error: 'server_error' }, { status: 500 });
}
