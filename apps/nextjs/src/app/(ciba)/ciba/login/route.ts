/**
 * EXPERIMENTAL — CIBA authentication device UI, sign in.
 *
 * The handler holds no logic: the submit-login step checks the binding
 * cookie, the csrf_token and the credentials, in that order, and reports what
 * happened as an outcome; respond() (../screens.ts) turns the outcome into a
 * screen.
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable.
 */
import { submitCibaLogin } from '../../../_oidc-provider/features/ciba/endpoints/ciba/steps/submit-login';
import { cibaLoginSubmissionOf } from '../../../_oidc-provider/features/ciba/request';
import { signingKeysUnavailable } from '../../../_oidc-provider/http';
import { dependencies } from '../../../_oidc-provider/provider';
import { respond } from '../screens';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * エンドユーザーをログインさせ、一覧の画面を返す。
 *
 * `POST /ciba/login` の処理である。
 * `submitCibaLogin()` が、ログイントランザクションのバインディング Cookie、`csrf_token`、認証情報（ユーザー名とパスワード）の順に確かめ、`respond()` がその結果を画面にする。
 * 成功すると、自分宛ての保留中のリクエストの一覧を、セッションの Cookie とバインディング Cookie を消す Cookie を付けて返す。
 * 検証に失敗すると 403 の OP のエラーページを、認証情報が誤っていれば残りの試行回数を添えたログインフォームを、上限に達すると 429 のエラーページを返す。
 *
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return signingKeysUnavailable();
  return respond(await submitCibaLogin(deps, await cibaLoginSubmissionOf(request)));
}
