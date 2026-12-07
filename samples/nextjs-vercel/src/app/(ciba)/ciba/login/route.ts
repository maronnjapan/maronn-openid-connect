/**
 * EXPERIMENTAL — CIBA authentication device UI, sign in.
 *
 * Binding first, then CSRF, then credentials: the binding proves this is the
 * browser the login form was issued to, and it must gate the step that would
 * otherwise let a forged POST plant an OP session in the victim's browser.
 *
 * The step, submitCibaLogin() of
 * _oidc-provider/features/ciba/endpoints/ciba/steps/, is the one the routers
 * of Hono, Express and Fastify call; respondToCiba() of ../screens.ts turns
 * its outcome into the next screen.
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable.
 */
import { cibaCookiesOf } from '../../../_oidc-provider/features/ciba/endpoints/ciba/request';
import { submitCibaLogin } from '../../../_oidc-provider/features/ciba/endpoints/ciba/steps/submit-login';
import { readFormFields, signingKeysUnavailable } from '../../../_oidc-provider/http';
import { dependencies } from '../../../_oidc-provider/provider';
import { respondToCiba } from '../screens';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * エンドユーザーをログインさせ、一覧の画面を返す。
 *
 * `POST /ciba/login` の処理で、ログイントランザクションのバインディング Cookie、`csrf_token`、認証情報（ユーザー名とパスワード）の順に確かめる。
 * 確かめるのは Hono などと同じステップ `submitCibaLogin()` で、その結果を `respondToCiba()` が画面にする。
 * バインディング Cookie は、このブラウザがログインフォームを受け取ったブラウザであることを示す。
 * 偽造された POST で被害者のブラウザに OP のセッションが作られるのを防ぐため、認証情報より前に確かめる。
 *
 * トランザクションが見つからない、期限切れ、別のブラウザに渡したもの（バインディング Cookie が一致しない）、`csrf_token` が一致しない、のどれかに当たると、403 の OP のエラーページを返す。
 * 認証情報が誤っていれば、残りの試行回数を添えたログインフォームを返す。
 * 上限に達するとトランザクションを削除し、429 のエラーページを返す。
 * 成功するとトランザクションを削除して新しい ID の OP のセッションを保存し、自分宛ての保留中のリクエストの一覧を、セッションの Cookie とバインディング Cookie を消す Cookie を付けて返す。
 * 署名鍵を読めないときは、フォームを読まずに 503 の `server_error` で応答する。
 *
 * @spec CIBA Core 1.0 §7.1
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return signingKeysUnavailable();
  const form = await readFormFields(request);
  return respondToCiba(
    await submitCibaLogin(deps, cibaCookiesOf(request), {
      loginTransactionId: String(form.get('login_transaction_id') ?? ''),
      csrfToken: String(form.get('csrf_token') ?? ''),
      username: String(form.get('username') ?? ''),
      password: String(form.get('password') ?? ''),
    }),
  );
}
