/**
 * Authorization Endpoint (OIDC Core 1.0 §3.1.2).
 *
 * The browser's entry into the flow, so every answer is a redirect or a page:
 * back to the client with the authorization response (a redirect, or the form
 * a form_post response is posted from), on to the login or consent screen,
 * or — for an error that must not go back to the client — to the OP's own
 * error page (app/oidc-error). Deciding WHICH of those applies — the whole
 * OIDC Core 1.0 §3.1.2 validation pipeline, SSO, prompt=none — is
 * processAuthorizationRequest() below; GET and POST only turn its outcome
 * into HTTP (respond()).
 */
import { buildTransactionPath } from '@maronn-openid-connect/core';
import { validateDpopJktParameter } from '../_oidc-provider/features/dpop/steps/validate-dpop-jkt';
import { resolveFormPostResponseContext } from '../_oidc-provider/features/form-post-response-mode/steps/resolve-form-post-response-mode';
import { validateHybridRequest } from '../_oidc-provider/features/hybrid-flow/steps/validate-hybrid-request';
import { resolveFragmentResponseContext } from '../_oidc-provider/features/implicit-flow/steps/resolve-fragment-response-mode';
import { validateImplicitRequest } from '../_oidc-provider/features/implicit-flow/steps/validate-implicit-request';
import { resolveJarmResponseContext } from '../_oidc-provider/features/jarm/steps/resolve-jarm-response-mode';
import { resolvePushedAuthorizationRequest } from '../_oidc-provider/features/par/steps/resolve-pushed-request';
import { fetchRequestUri } from '../_oidc-provider/features/request-object/steps/fetch-request-uri';
import { resolveRequestObject } from '../_oidc-provider/features/request-object/steps/resolve-request-object';
import type { AuthorizationOutcome } from '../_oidc-provider/endpoints/authorize/outcome';
import { rawAuthorizationRequestOf, sessionRequestInputOf } from '../_oidc-provider/endpoints/authorize/request';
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
import type { ProviderDependencies } from '../_oidc-provider/dependencies';
import type { ProviderEdge } from '../_oidc-provider/edge';
import { redirectToErrorPage, signingKeysUnavailable } from '../_oidc-provider/http';
import { respondToClient } from '../_oidc-provider/pages/authorization-response';
import { redirectWithCookies } from '../_oidc-provider/pages/respond';
import { dependencies, edge } from '../_oidc-provider/provider';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * `GET /authorize` の認可リクエストを処理し、結果を HTTP レスポンスにして返す。
 *
 * 認可エンドポイントは GET と POST の両方を受け付ける（OIDC Core 1.0 §3.1.2.1）。
 *
 * @spec OIDC Core 1.0 §3.1.2.1
 */
export async function GET(request: Request): Promise<Response> {
  return handleAuthorizationRequest(request);
}

/**
 * `POST /authorize` の認可リクエストを処理し、結果を HTTP レスポンスにして返す。
 *
 * 認可エンドポイントは GET と POST の両方を受け付ける（OIDC Core 1.0 §3.1.2.1）。
 *
 * @spec OIDC Core 1.0 §3.1.2.1
 */
export async function POST(request: Request): Promise<Response> {
  return handleAuthorizationRequest(request);
}

/**
 * 認可リクエストを処理し、結果を HTTP レスポンスにして返す。
 *
 * 依存は `dependencies()`（`provider.ts`）でリクエストごとに組み立てる。
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 */
async function handleAuthorizationRequest(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return signingKeysUnavailable();
  return respond(deps, request, await processAuthorizationRequest(deps, request, edge));
}

/**
 * OP の画面（`/login` か `/consent`）の URL を返す。
 *
 * Include the random transaction ID in the URL; the screen requires it to match the cookie.
 *
 * URL はリクエストの URL ではなく `issuer`（設定の `issuer`）から作る。
 * 実行環境によってはリクエストの URL を `Host` ヘッダーから求めるので、リクエストの URL から作ると、送信者がリダイレクト先のオリジンを選べてしまう（RFC 9700 §2.1 は、信頼できる URI にだけリダイレクトするよう求めている）。
 * OP 自身を指す URL は、公開している `issuer` を基準にする（OIDC Discovery 1.0 §3）。
 */
function screenUrl(issuer: string, path: '/login' | '/consent', transactionId: string): string {
  return new URL(buildTransactionPath(path, transactionId), issuer).toString();
}

/**
 * 認可リクエストの処理結果を HTTP レスポンスにして返す。
 *
 * 結果の種類（`outcome.kind`）ごとに、次のように応答する。
 * - `bad_request`: 400 の JSON で OAuth のエラーレスポンスを返す。
 * - `authorization_response`: 認可レスポンスでクライアントに応答する（302 のリダイレクトか、`form_post` のフォーム）。結果に Cookie があれば付ける。
 * - `login` と `consent`: 結果に入っているトランザクションの Cookie を付けて、ログイン画面か同意画面へ 302 でリダイレクトする。
 * - `error`: `Accept` ヘッダーが `application/json` を含めば 400 の JSON で応答し、そうでなければブラウザを OP のエラー画面（`app/oidc-error/page.tsx`）へ 303 でリダイレクトする。
 * - それ以外（`server_error`）: 500 の JSON で `server_error` を返す。
 */
function respond(deps: Pick<ProviderDependencies, 'config'>, request: Request, outcome: AuthorizationOutcome): Response {
  const issuer = deps.config.issuer;
  if (outcome.kind === 'bad_request') {
    // リクエストの形式の誤り（`POST` の `Content-Type` の誤り、パラメータの重複、`client_id` の欠落）には、400 の JSON で OAuth のエラーレスポンスを返す。
    // まだトランザクションが無く、画面に表示するものが無いためである。
    return Response.json({ error: outcome.error, error_description: outcome.errorDescription }, { status: 400 });
  }
  if (outcome.kind === 'authorization_response') {
    // 認可コードかリダイレクトできるエラーを、リクエストが求めたレスポンスモードでクライアントへ返す。
    // 機能が成功の認可レスポンスに足した Cookie（Session Management のブラウザ状態など）も付ける。
    return respondToClient(outcome.response, outcome.cookies);
  }
  if (outcome.kind === 'login') {
    return redirectWithCookies(screenUrl(issuer, '/login', outcome.transactionId), outcome.cookies);
  }
  if (outcome.kind === 'consent') {
    return redirectWithCookies(screenUrl(issuer, '/consent', outcome.transactionId), outcome.cookies);
  }
  if (outcome.kind === 'error') {
    // リダイレクトできないエラー（未知の `client_id`、登録されていない `redirect_uri`、フラグメントを含む `redirect_uri`、対応するリクエストが見つからない `request_uri`）は、クライアントへ返さず OP で応答する（OIDC Core 1.0 §3.1.2.2）。
    // `Accept` ヘッダーで JSON を求めるプログラムの呼び出し元には 400 の JSON で OAuth のエラーレスポンスを返し、ブラウザは OP のエラー画面へ移す。
    // OIDF の適合性テストの `oidcc-ensure-registered-redirect-uri` は、このエラー画面のスクリーンショットを撮る。
    if ((request.headers.get('Accept') ?? '').includes('application/json')) {
      return Response.json({ error: outcome.error, error_description: outcome.errorDescription }, { status: 400 });
    }
    return redirectToErrorPage(issuer, outcome.error, outcome.errorDescription);
  }
  return Response.json({ error: 'server_error' }, { status: 500 });
}

/**
 * ステップを順に実行し、認可リクエストの処理結果を返す。
 *
 * 各ブロックは一つのステップ（`maronn-oidc graph --detail steps --endpoint authorize` の箱一つ）を呼ぶ。
 * リクエストを解析し、クライアントと `redirect_uri` を特定し、パラメータを検証し、トランザクションを作り、`id_token_hint` を検証してから、`prompt=none` と SSO を試し、どちらにも当たらなければログイン画面へ移る。
 * 目印の行に機能の名前があるブロックはその機能のもので、そのステップは `features/<id>/` にある。
 *
 * 返す結果は、クライアントへの認可レスポンス、ログイン画面か同意画面へ移ること、OP で応答するエラーのどれかである。
 * この関数は `Response` を作らない。
 * `GET` と `POST` のハンドラが、`respond()` で結果を HTTP のレスポンスにする。
 * ステップが例外を投げると、`authorizationErrorOutcome()` がそれを結果に変える。
 *
 * @spec OIDC Core 1.0 §3.1.2
 */
async function processAuthorizationRequest(
  deps: ProviderDependencies,
  request: Request,
  edge: ProviderEdge,
): Promise<AuthorizationOutcome> {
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
    const parsed = parseAuthorizationRequest(await rawAuthorizationRequestOf(request));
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
    const silent = await completePromptNoneRequest(deps, sessionRequestInputOf(request, edge), { promptValues, transactionId, transaction, verifiedHintSubject, issuer, responseMode });
    if (silent !== undefined) {
      if ('kind' in silent) return silent;
      return issueAuthorizationCodeResponse(deps, { transactionId, transaction, session: silent.session, issuer, responseMode });
    }

    // [reuse-session] SSO: 有効な OP のセッションを再利用する — OIDC Core 1.0 §3.1.2.3
    const sso = await reuseExistingSession(deps, sessionRequestInputOf(request, edge), { promptValues, transactionId, transaction, transactionTtlSeconds, verifiedHintSubject });
    if (sso !== undefined) {
      if ('kind' in sso) return sso;
      return issueAuthorizationCodeResponse(deps, { transactionId, transaction, session: sso.session, issuer, responseMode });
    }

    // [continue-to-login] ログイン画面へ進む — OIDC Core 1.0 §3.1.2.3
    return continueToLogin(transactionId, transactionTtlSeconds);
  } catch (error) {
    return authorizationErrorOutcome(deps, error, responseMode);
  }
}
