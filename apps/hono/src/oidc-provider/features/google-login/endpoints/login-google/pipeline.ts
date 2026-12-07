import type { ProviderDependencies } from '../../../../endpoints/handler.js';
import type { GoogleCallbackSubmission, GoogleLoginOutcome } from './outcome.js';
import { googleCallbackCookiesOf, sessionCookieOf } from './request.js';
import { discardSessionForFreshLogin } from './steps/discard-session-for-fresh-login.js';
import { establishBrowserSession } from './steps/establish-session.js';
import { handOffToConsent } from './steps/hand-off-to-consent.js';
import { loadTransactionById } from './steps/load-transaction.js';
import { verifyGoogleLoginCallback } from './steps/verify-google-callback.js';

/**
 * EXTENSION (google-login) — the Google login callback (login_uri), API layer.
 *
 * Sign in with Google (redirect mode) posts the ID token to POST
 * /login/google once the user picks an account. completeGoogleLogin() checks
 * it and establishes the OP session exactly like a password login — the last
 * steps are the login endpoint's own — and reports the outcome; page.ts
 * turns it into HTTP. Each block calls one step (one box of
 * `maronn-oidc graph --detail steps --endpoint login-google`).
 *
 * It takes the dependencies of the request (deps), the Google login
 * configuration, the Web standard Request, whose Cookie header the mappers of
 * request.ts read, and the fields of the form. page.ts passes
 * dependenciesOf(c), config.googleLogin once it has checked that it is set,
 * c.req.raw and the fields it read.
 */

export type { GoogleLoginOutcome } from './outcome.js';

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
 * `googleLogin` には、`config.googleLogin` が設定されていることを確かめた `page.ts` が、その設定を渡す。
 * `page.ts` がこの結果を、同意画面へのリダイレクトかエラーページにして応答する。
 */
export async function completeGoogleLogin(
  deps: ProviderDependencies,
  googleLogin: NonNullable<ProviderDependencies['config']['googleLogin']>,
  request: Request,
  submission: GoogleCallbackSubmission,
): Promise<GoogleLoginOutcome> {
  // [verify-google-callback] Google の ID トークンと nonce を検証する
  const verified = await verifyGoogleLoginCallback(deps, googleLogin, googleCallbackCookiesOf(request), submission);
  if ('kind' in verified) return verified;
  const { transactionId, subject } = verified;

  // [load-transaction] nonce を発行したトランザクションを読み込む
  const loaded = await loadTransactionById(deps, transactionId);
  if ('kind' in loaded) return loaded;
  const { transaction } = loaded;

  // [discard-session-for-fresh-login] prompt=login: 既存のセッションを破棄する — OIDC Core 1.0 §3.1.2.1
  await discardSessionForFreshLogin(deps, transactionId, transaction, sessionCookieOf(request));

  // [establish-session] ブラウザに OP のセッションを確立する — OIDC Core 1.0 §3.1.2.3
  const { sessionId, authTime } = await establishBrowserSession(deps, subject);

  // [hand-off-to-consent] 認証したサブジェクトを同意のために保存する
  return handOffToConsent(deps, transactionId, subject, sessionId, authTime);
}
