/**
 * The Route Handler of the login form (POST /login/submit).
 *
 * Each block of submitLogin() calls one step of the login endpoint
 * (_oidc-provider/endpoints/login/steps/), the same functions the pipelines of
 * the other frameworks call, in the same order: check where the form was
 * posted from, load the transaction, check the csrf_token, authenticate the
 * End-User, count a failed attempt, and once signed in, discard the session
 * prompt=login replaces, establish the OP session and hand it to the consent
 * step.
 *
 * The blocks take the dependencies of the request (deps) and the values the
 * mappers read from the Request (_oidc-provider/endpoints/login/request.ts)
 * and from the form (../request.ts). The form is read only once its origin is
 * checked. The steps report outcomes, and the blocks turn them into the
 * redirects of the login screen: an error to the OP's error page, wrong
 * credentials back to the form with the attempts left, and a login to the
 * consent screen with the session cookie.
 */
import { NextResponse } from 'next/server';
import { AuthTransactionErrorCode, buildTransactionPath } from '@maronn-openid-connect/core';
import type { ProviderDependencies } from '../../_oidc-provider/dependencies';
import { formPostOriginOf, sessionCookieOf, transactionReferenceOf } from '../../_oidc-provider/endpoints/login/request';
import { authenticateEndUser } from '../../_oidc-provider/endpoints/login/steps/authenticate-user';
import { discardSessionForFreshLogin } from '../../_oidc-provider/endpoints/login/steps/discard-session-for-fresh-login';
import { establishBrowserSession } from '../../_oidc-provider/endpoints/login/steps/establish-session';
import { handOffToConsent } from '../../_oidc-provider/endpoints/login/steps/hand-off-to-consent';
import { loadTransaction } from '../../_oidc-provider/endpoints/login/steps/load-transaction';
import { recordLoginFailure } from '../../_oidc-provider/endpoints/login/steps/record-login-failure';
import { rejectCrossOriginFormPost } from '../../_oidc-provider/endpoints/login/steps/reject-cross-origin-post';
import { validateLoginCsrfToken } from '../../_oidc-provider/endpoints/login/steps/validate-csrf-token';
import {
  readFormFields,
  redirectToErrorPage,
  redirectToErrorPageFor,
  redirectWithCookies,
  signingKeysUnavailable,
} from '../../_oidc-provider/http';
import { dependencies } from '../../_oidc-provider/provider';
import { loginSubmissionOf } from '../request';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * ログインフォームの POST に、`submitLogin()` が決めたリダイレクトで応答する。
 *
 * 署名鍵を読み込めないときは、ほかのエンドポイントと同じく、フォームを確かめる前に 503 の `server_error` で応答する（`signingKeysUnavailable()`）。
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return signingKeysUnavailable();
  return submitLogin(deps, request);
}

/**
 * フォームの認証情報を確かめ、合えば OP のセッションを確立して同意画面へリダイレクトする。
 *
 * Cookie、URL、フォームの `transaction_id` が同じトランザクションを指し、`csrf_token` がそのトランザクションのものであるときだけ、認証情報を確かめる。
 * 認証できれば、`prompt` に `login` か `select_account` があるときは既存のセッションを破棄してから OP のセッションを確立し、セッションの Cookie を付けて `/consent` へ 303 でリダイレクトする。
 * 認証情報が誤っていれば失敗を 1 回数え、試行回数が残っていれば残りの回数を添えてログイン画面へ、使い切っていれば OP のエラーページへ、303 でリダイレクトする。
 * フォームが別オリジンから送られたとき、トランザクションが見つからないとき、`csrf_token` が一致しないときは、OP のエラーページへ 303 でリダイレクトする。
 *
 * @spec OIDC Core 1.0 §3.1.2.3
 */
async function submitLogin(deps: ProviderDependencies, request: Request): Promise<Response> {
  // [reject-cross-origin-post] 別オリジンからのフォーム POST を拒否する
  // 最初に、フォームの送信元を、ブラウザ自身が付けるヘッダーで確かめる（cookies.ts の `isSameOriginFormPost()`）。
  // この確認は Cookie にも `csrf_token` にも依存しないので、両方を仕込まれていても偽造された POST を止められる。
  const sameOriginError = rejectCrossOriginFormPost(deps, formPostOriginOf(request));
  if (sameOriginError) return redirectToErrorPageFor(sameOriginError);

  // [load-transaction] Cookie が指すトランザクションを読み込む
  // Cookie、URL、フォームの `transaction_id` が、どれも同じトランザクションを指すときだけ読み込む。
  const input = loginSubmissionOf(await readFormFields(request));
  const loaded = await loadTransaction(deps, transactionReferenceOf(request), [input.transactionId]);
  if ('kind' in loaded) return redirectToErrorPageFor(loaded);
  const { transactionId, transaction } = loaded;

  // [validate-csrf-token] csrf_token をトランザクションと照合する
  // 一致すれば、このトランザクションのために OP が描画したフォームから送られたと分かる。
  const csrfError = validateLoginCsrfToken(transaction, input.csrfToken);
  if (csrfError) return redirectToErrorPageFor(csrfError);

  // [authenticate-user] 認証情報を確かめる
  const user = await authenticateEndUser(deps, input.username, input.password);
  if (!user) {
    // [record-login-failure] 失敗した試行を数える（ロックアウト）
    // 試行回数を使い切ったときはトランザクションを削除してエラーページへ、残っているときは同じトランザクションのフォームへ、残りの回数を添えて戻す。
    const failure = await recordLoginFailure(deps, transactionId, transaction);
    if (!failure.canRetry) {
      return redirectToErrorPage(
        AuthTransactionErrorCode.MaxAttemptsExceeded,
        'Too many login attempts. Start again from the application.',
      );
    }
    const retry = new URL(buildTransactionPath('/login', transactionId), deps.config.issuer);
    retry.searchParams.set('error', 'invalid_credentials');
    retry.searchParams.set('remaining', String(failure.remainingAttempts));
    return NextResponse.redirect(retry, 303);
  }

  // [discard-session-for-fresh-login] prompt=login: 既存のセッションを破棄する — OIDC Core 1.0 §3.1.2.1
  await discardSessionForFreshLogin(deps, transactionId, transaction, sessionCookieOf(request));

  // [establish-session] ブラウザに OP のセッションを確立する — OIDC Core 1.0 §3.1.2.3
  const { sessionId, authTime } = await establishBrowserSession(deps, user.sub);

  // [hand-off-to-consent] 認証したサブジェクトを同意のために保存する
  const authenticated = await handOffToConsent(deps, transactionId, user.sub, sessionId, authTime);
  return redirectWithCookies(
    new URL(buildTransactionPath('/consent', transactionId), deps.config.issuer),
    authenticated.cookies,
  );
}
