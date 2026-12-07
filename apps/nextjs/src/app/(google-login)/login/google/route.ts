/**
 * EXTENSION (google-login) — the Google login callback (login_uri).
 *
 * Sign in with Google (redirect mode) posts the ID token here once the user
 * picks an account. A Route Handler rather than a Server Action: the POST comes
 * from Google's page and carries no Server Action id. After the callback checks
 * it continues exactly like a password login: same session, same consent step.
 *
 * Each block of completeGoogleLogin() calls one step of the login-google
 * endpoint (_oidc-provider/features/google-login/endpoints/login-google/steps/),
 * the same functions the pipeline of the other frameworks calls, in the same
 * order; the last four are the login endpoint's own. The blocks take the
 * dependencies of the request (deps) and the values the mappers read from the
 * Request (_oidc-provider/features/google-login/endpoints/login-google/request.ts)
 * and from the form (./request.ts), and turn what the steps report into the
 * redirects of the callback.
 *
 * The transaction cookie does not come along: Google's POST is a cross-site
 * navigation, so the browser withholds SameSite=Lax cookies. The single-use
 * nonce stands in for it — it was issued on the login page, which only the
 * browser holding the cookie could load. The consent step that follows is a
 * plain navigation again and reads the cookie as usual.
 *
 * A failed callback ends on the OP's error page (oidc-error/page.tsx), like
 * every error that must not reach a client.
 */
import { notFound } from 'next/navigation';
import { buildTransactionPath } from '@maronn-openid-connect/core';
import type { ProviderDependencies } from '../../../_oidc-provider/dependencies';
import type { GoogleLoginConfig } from '../../../_oidc-provider/features/google-login/config';
import {
  googleCallbackCookiesOf,
  sessionCookieOf,
} from '../../../_oidc-provider/features/google-login/endpoints/login-google/request';
import { discardSessionForFreshLogin } from '../../../_oidc-provider/features/google-login/endpoints/login-google/steps/discard-session-for-fresh-login';
import { establishBrowserSession } from '../../../_oidc-provider/features/google-login/endpoints/login-google/steps/establish-session';
import { handOffToConsent } from '../../../_oidc-provider/features/google-login/endpoints/login-google/steps/hand-off-to-consent';
import { loadTransactionById } from '../../../_oidc-provider/features/google-login/endpoints/login-google/steps/load-transaction';
import { verifyGoogleLoginCallback } from '../../../_oidc-provider/features/google-login/endpoints/login-google/steps/verify-google-callback';
import {
  readFormFields,
  redirectToErrorPageFor,
  redirectWithCookies,
  signingKeysUnavailable,
} from '../../../_oidc-provider/http';
import { dependencies } from '../../../_oidc-provider/provider';
import { googleCallbackSubmissionOf } from './request';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Google でのログインのコールバックに、`completeGoogleLogin()` が決めたリダイレクトで応答する。
 *
 * 署名鍵を読み込めないときは、ほかのエンドポイントと同じく、フォームを読む前に 503 の `server_error` で応答する（`signingKeysUnavailable()`）。
 * `config.googleLogin` が設定されていなければ、Google でのログインは始まらないので、このコールバックはないものとして、フォームを読まずに 404 で応答する。
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return signingKeysUnavailable();
  const { googleLogin } = deps.config;
  if (!googleLogin) notFound();
  return completeGoogleLogin(deps, googleLogin, request);
}

/**
 * ID トークンでログインし、同意画面へリダイレクトする。
 *
 * 「Google でログイン」を終えたブラウザから届いた ID トークンと `nonce` を検証して Google アカウントに対応する OP のユーザーを特定し（初回のログインならユーザーを作る）、`nonce` を発行したトランザクションのために OP のセッションを確立して、セッションの Cookie を付けて `/consent` へ 302 でリダイレクトする。
 * `prompt` に `login` か `select_account` があれば、セッションを確立する前に既存のセッションを破棄する。
 *
 * 検証（CSRF の Cookie、ID トークン、`nonce`、設定したときは `hd` と `email_verified`）に失敗したときと、トランザクションがないか期限切れのときは、OP のエラーページへ 303 でリダイレクトする。
 * `nonce` を検証するまでは、どのトランザクションの POST なのか OP には分からないので、失敗をクライアントへリダイレクトすることはない。
 *
 * @spec OIDC Core 1.0 §3.1.2.3
 */
async function completeGoogleLogin(
  deps: ProviderDependencies,
  googleLogin: GoogleLoginConfig,
  request: Request,
): Promise<Response> {
  // [verify-google-callback] Google の ID トークンと nonce を検証する
  const submission = googleCallbackSubmissionOf(await readFormFields(request));
  const verified = await verifyGoogleLoginCallback(deps, googleLogin, googleCallbackCookiesOf(request), submission);
  if ('kind' in verified) return redirectToErrorPageFor(verified);
  const { transactionId, subject } = verified;

  // [load-transaction] nonce を発行したトランザクションを読み込む
  const loaded = await loadTransactionById(deps, transactionId);
  if ('kind' in loaded) return redirectToErrorPageFor(loaded);
  const { transaction } = loaded;

  // [discard-session-for-fresh-login] prompt=login: 既存のセッションを破棄する — OIDC Core 1.0 §3.1.2.1
  await discardSessionForFreshLogin(deps, transactionId, transaction, sessionCookieOf(request));

  // [establish-session] ブラウザに OP のセッションを確立する — OIDC Core 1.0 §3.1.2.3
  const { sessionId, authTime } = await establishBrowserSession(deps, subject);

  // [hand-off-to-consent] 認証したサブジェクトを同意のために保存する
  const authenticated = await handOffToConsent(deps, transactionId, subject, sessionId, authTime);
  return redirectWithCookies(
    new URL(buildTransactionPath('/consent', transactionId), deps.config.issuer),
    authenticated.cookies,
    302,
  );
}
