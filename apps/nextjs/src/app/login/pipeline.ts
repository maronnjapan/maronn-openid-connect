import type { LoginError, LoginOutcome, LoginRequestInput, LoginScreen, LoginSubmission } from '../_oidc-provider/endpoints/login/screen';
import { authenticateEndUser } from '../_oidc-provider/endpoints/login/steps/authenticate-user';
import { describeLoginScreen } from '../_oidc-provider/endpoints/login/steps/describe-login-screen';
import { discardSessionForFreshLogin } from '../_oidc-provider/endpoints/login/steps/discard-session-for-fresh-login';
import { establishBrowserSession } from '../_oidc-provider/endpoints/login/steps/establish-session';
import { handOffToConsent } from '../_oidc-provider/endpoints/login/steps/hand-off-to-consent';
import { loadTransaction } from '../_oidc-provider/endpoints/login/steps/load-transaction';
import { recordLoginFailure } from '../_oidc-provider/endpoints/login/steps/record-login-failure';
import { rejectCrossOriginFormPost } from '../_oidc-provider/endpoints/login/steps/reject-cross-origin-post';
import { validateLoginCsrfToken } from '../_oidc-provider/endpoints/login/steps/validate-csrf-token';
import type { ProviderDependencies } from '../_oidc-provider/dependencies';

/**
 * Login step (API layer: logic only).
 *
 * Everything the login screen has to decide is a step (steps/), one box of
 * `maronn-oidc graph --detail steps --endpoint login`: finding the
 * transaction through the transaction cookie (loadTransaction), the
 * csrf_token check (validateLoginCsrfToken), the credential check
 * (authenticateEndUser), the lockout (recordLoginFailure), the OP session
 * cookie (establishBrowserSession) and the hand-off to the consent step
 * (handOffToConsent). None of them builds a Response — each returns an
 * outcome, and page.tsx (GET /login) and submit/route.ts (POST
 * /login/submit) turn that outcome into a screen or a redirect.
 * prepareLogin() (GET) and submitLogin() (POST) run them in the order the
 * screen needs, so the UI can be changed without touching this file.
 */

/**
 * トランザクションを読み込み、ログイン画面の内容を返す。
 *
 * ログインのページ（page.tsx）が呼ぶ。
 * 依存（`deps`）と、リクエストから取り出した値（`input`、`_oidc-provider/pages/page-request.ts` の `transactionReferenceOf()`）だけを受け取る。
 * トランザクションは、ブラウザの Cookie が指すものを読み込む。
 * ログイン画面の内容は、`csrf_token`、`login_hint`、機能が加えるほかのログイン方法の表示である。
 * トランザクションを読み込めないときは、代わりに表示するエラー（`kind: 'error'`）を返す。
 */
export async function prepareLogin(
  deps: ProviderDependencies,
  input: LoginRequestInput,
): Promise<LoginScreen | LoginError> {
  // [load-transaction] Cookie が指すトランザクションを読み込む
  const loaded = await loadTransaction(deps, input);
  if ('kind' in loaded) return loaded;

  // [describe-login-screen] ログイン画面の表示内容を組み立てる — OIDC Core 1.0 §3.1.2.1 (login_hint)
  return describeLoginScreen(deps, loaded.transactionId, loaded.transaction);
}

/**
 * 認証情報を確かめ、合えば OP のセッションを確立する。
 *
 * POST `/login/submit` のルートハンドラ（submit/route.ts）が呼ぶ。
 * 依存（`deps`）と、リクエストから取り出した値（`input`、request.ts の `loginSubmissionOf()`）だけを受け取る。
 * 認証に成功すると、OP のセッションを確立し、セッションの Cookie を含む `authenticated` を返す。
 * 認証情報が誤っていれば失敗を数え、試行回数が残っていれば再表示するフォームの内容と残りの回数を含む `invalid_credentials` を、使い切っていれば `locked_out` を返す。
 * フォームが別オリジンから送られたとき、トランザクションが見つからないとき、`csrf_token` が一致しないときは、エラー（`kind: 'error'`）を返す。
 *
 * ステップの順は画面に合わせて固定してある（`maronn-oidc graph --detail steps --endpoint login` で確かめられる）。
 */
export async function submitLogin(deps: ProviderDependencies, input: LoginSubmission): Promise<LoginOutcome> {
  const { csrfToken, username, password } = input;

  // [reject-cross-origin-post] 別オリジンからのフォーム POST を拒否する
  // 最初に、フォームの送信元を、ブラウザ自身が付けるヘッダーで確かめる（cookies.ts の `isSameOriginFormPost()`）。
  // この確認は Cookie にも `csrf_token` にも依存しないので、両方を仕込まれていても偽造された POST を止められる。
  const sameOriginError = rejectCrossOriginFormPost(deps, input);
  if (sameOriginError) return sameOriginError;

  // [load-transaction] Cookie が指すトランザクションを読み込む
  const loaded = await loadTransaction(deps, input, [input.transactionId]);
  if ('kind' in loaded) return loaded;
  const { transactionId, transaction } = loaded;

  // [validate-csrf-token] csrf_token をトランザクションと照合する
  // 一致すれば、このトランザクションのために OP が描画したフォームから送られたと分かる。
  const csrfError = validateLoginCsrfToken(transaction, csrfToken);
  if (csrfError) return csrfError;

  // [authenticate-user] 認証情報を確かめる
  const user = await authenticateEndUser(deps, username, password);
  if (!user) {
    // [record-login-failure] 失敗した試行を数える（ロックアウト）
    // 試行回数を使い切ったときはトランザクションを削除して `locked_out` を返し、残っているときは残りの回数を添えてフォームを再表示する。
    const failure = await recordLoginFailure(deps, transactionId, transaction);
    if (!failure.canRetry) {
      return { kind: 'locked_out' };
    }
    return {
      kind: 'invalid_credentials',
      screen: await describeLoginScreen(deps, transactionId, transaction),
      remainingAttempts: failure.remainingAttempts,
    };
  }

  // [discard-session-for-fresh-login] prompt=login: 既存のセッションを破棄する — OIDC Core 1.0 §3.1.2.1
  await discardSessionForFreshLogin(deps, input, transactionId, transaction);

  // [establish-session] ブラウザに OP のセッションを確立する — OIDC Core 1.0 §3.1.2.3
  const { sessionId, authTime } = await establishBrowserSession(deps, user.sub);

  // [hand-off-to-consent] 認証したサブジェクトを同意のために保存する
  return handOffToConsent(deps, transactionId, user.sub, sessionId, authTime);
}
