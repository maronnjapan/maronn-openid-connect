/**
 * Login submission: the Route Handler the login form of login/page.tsx posts
 * to. It holds no OIDC logic: submitLogin() (../pipeline.ts) checks the form,
 * authenticates the End-User and establishes the OP session, and reports what
 * happened as an outcome; this file turns the outcome into a redirect.
 */
import { AuthTransactionErrorCode, buildTransactionPath } from '@maronn-openid-connect/core';
import { loginSubmissionOf } from '../../_oidc-provider/endpoints/login/request';
import { redirectToErrorPage, signingKeysUnavailable } from '../../_oidc-provider/http';
import { redirectWithCookies } from '../../_oidc-provider/pages/respond';
import { dependencies } from '../../_oidc-provider/provider';
import { submitLogin } from '../pipeline';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * ログインフォームの送信を処理し、次の画面へリダイレクトする。
 *
 * `POST /login/submit` のルートハンドラである。
 * 認証に成功すると、OP のセッションの Cookie を付けて `/consent` へ 303 でリダイレクトする。
 * 認証情報が誤っていて試行回数が残っていれば、`error=invalid_credentials` と残りの回数（`remaining`）を付けて `/login` へ 303 でリダイレクトし、フォームを再表示させる。
 * 試行回数を使い切ったとき、フォームが別オリジンから送られたとき、トランザクションが見つからないか期限切れのとき、`csrf_token` が一致しないときは、OP のエラー画面へ 303 でリダイレクトする。
 * URL はどれも、リクエストの URL ではなく設定の `issuer` から作る（OIDC Discovery 1.0 §3、RFC 9700 §2.1）。
 *
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return signingKeysUnavailable();
  const issuer = deps.config.issuer;

  const outcome = await submitLogin(deps, await loginSubmissionOf(request));

  if (outcome.kind === 'error') return redirectToErrorPage(issuer, outcome.error, outcome.errorDescription);
  if (outcome.kind === 'locked_out') {
    return redirectToErrorPage(
      issuer,
      AuthTransactionErrorCode.MaxAttemptsExceeded,
      'Too many login attempts. Start again from the application.',
    );
  }
  if (outcome.kind === 'invalid_credentials') {
    // The same form again, with the failure shown: the login page reads both from the query.
    const retry = new URL(buildTransactionPath('/login', outcome.screen.transactionId), issuer);
    retry.searchParams.set('error', 'invalid_credentials');
    retry.searchParams.set('remaining', String(outcome.remainingAttempts));
    return redirectWithCookies(retry.toString(), [], 303);
  }
  // Signed in: set the OP session cookie and continue to the consent step.
  return redirectWithCookies(
    new URL(buildTransactionPath('/consent', outcome.transactionId), issuer).toString(),
    outcome.cookies,
    303,
  );
}
