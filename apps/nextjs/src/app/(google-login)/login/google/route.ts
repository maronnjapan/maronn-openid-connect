/**
 * EXTENSION (google-login) — the Google login callback (login_uri).
 *
 * Sign in with Google (redirect mode) posts the ID token here once the user
 * picks an account. A Route Handler rather than a Server Action: the POST comes
 * from Google's page and carries no Server Action id. completeGoogleLogin()
 * below checks it and establishes the OP session exactly like a password
 * login — the last steps are the login endpoint's own — and reports the
 * outcome; POST turns it into HTTP. Each block calls one step (one box of
 * `maronn-oidc graph --detail steps --endpoint login-google`).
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
import { buildTransactionPath } from '../../../_oidc-provider/core';
import type { GoogleLoginCallbackInput, GoogleLoginOutcome } from '../../../_oidc-provider/features/google-login/endpoints/login-google/outcome';
import { discardSessionForFreshLogin } from '../../../_oidc-provider/features/google-login/endpoints/login-google/steps/discard-session-for-fresh-login';
import { establishBrowserSession } from '../../../_oidc-provider/features/google-login/endpoints/login-google/steps/establish-session';
import { handOffToConsent } from '../../../_oidc-provider/features/google-login/endpoints/login-google/steps/hand-off-to-consent';
import { loadTransactionById } from '../../../_oidc-provider/features/google-login/endpoints/login-google/steps/load-transaction';
import { verifyGoogleLoginCallback } from '../../../_oidc-provider/features/google-login/endpoints/login-google/steps/verify-google-callback';
import type { ProviderDependencies } from '../../../_oidc-provider/dependencies';
import { googleLoginCallbackOf } from '../../../_oidc-provider/features/google-login/request';
import { redirectToErrorPage, signingKeysUnavailable } from '../../../_oidc-provider/http';
import { redirectWithCookies } from '../../../_oidc-provider/pages/respond';
import { dependencies } from '../../../_oidc-provider/provider';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * ID トークンでログインし、同意画面へリダイレクトする。
 *
 * `POST /login/google` のルートハンドラで、「Google でログイン」を終えたブラウザから ID トークンが POST で届く。
 * `completeGoogleLogin()` の結果が `authenticated` なら、OP のセッションの Cookie を付けて `/consent` へ 302 でリダイレクトする。
 * 検証（CSRF の Cookie、ID トークン、`nonce`、設定したときは `hd` と `email_verified`）に失敗したときと、トランザクションがないか期限切れのときは、OP のエラー画面へ 303 でリダイレクトする。
 * `config.googleLogin` が設定されていなければ 404 で応答する。
 * URL はどれも、リクエストの URL ではなく設定の `issuer` から作る（OIDC Discovery 1.0 §3、RFC 9700 §2.1）。
 *
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return signingKeysUnavailable();
  const issuer = deps.config.issuer;

  const outcome = await completeGoogleLogin(deps, await googleLoginCallbackOf(request));
  // `config.googleLogin` がなければ Google でのログインは始まらないので、このコールバックはないものとして 404 で応答する。
  if (outcome.kind === 'not_configured') notFound();
  if (outcome.kind === 'error') return redirectToErrorPage(issuer, outcome.error, outcome.errorDescription);
  return redirectWithCookies(
    new URL(buildTransactionPath('/consent', outcome.transactionId), issuer).toString(),
    outcome.cookies,
  );
}

/**
 * ステップを順に実行し、ログインの結果を返す。
 *
 * `POST /login/google` の処理である。
 * Google の ID トークンと `nonce` を検証してアカウントに対応する OP のユーザーを特定し、`nonce` を発行したトランザクションを読み込んで、OP のセッションを確立し、同意のステップに引き継ぐ。
 * `prompt` に `login` か `select_account` があれば、セッションを確立する前に既存のセッションを破棄する。
 * トランザクションの読み込みから同意のステップへの引き継ぎまでは、パスワードによるログイン（`POST /login`）と同じ関数を使う。
 *
 * 成功すると、セッションの Cookie を付けた `authenticated` を返す。
 * 検証かトランザクションの読み込みに失敗すると、そのステップが返したエラーを返し、セッションは作らない。
 * `config.googleLogin` が設定されていなければ、何もせずに `not_configured` を返す。
 * `POST` のハンドラがこの結果を、同意画面へのリダイレクトかエラー画面へのリダイレクトにして応答する。
 */
async function completeGoogleLogin(
  deps: ProviderDependencies,
  input: GoogleLoginCallbackInput,
): Promise<GoogleLoginOutcome> {
  const config = deps.config;
  if (!config.googleLogin) {
    return { kind: 'not_configured' };
  }

  // [verify-google-callback] Google の ID トークンと nonce を検証する
  const verified = await verifyGoogleLoginCallback(deps, input, config.googleLogin);
  if ('kind' in verified) return verified;
  const { transactionId, subject } = verified;

  // [load-transaction] nonce を発行したトランザクションを読み込む
  const loaded = await loadTransactionById(deps, transactionId);
  if ('kind' in loaded) return loaded;
  const { transaction } = loaded;

  // [discard-session-for-fresh-login] prompt=login: 既存のセッションを破棄する — OIDC Core 1.0 §3.1.2.1
  await discardSessionForFreshLogin(deps, input, transactionId, transaction);

  // [establish-session] ブラウザに OP のセッションを確立する — OIDC Core 1.0 §3.1.2.3
  const { sessionId, authTime } = await establishBrowserSession(deps, subject);

  // [hand-off-to-consent] 認証したサブジェクトを同意のために保存する
  return handOffToConsent(deps, transactionId, subject, sessionId, authTime);
}
