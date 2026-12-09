/**
 * EXPERIMENTAL — device verification UI, step 2: sign in (RFC 8628 §3.3).
 *
 * The handler holds no logic: the submit-login step checks the binding
 * cookie, the csrf_token and the credentials, in that order, and reports what
 * happened as an outcome; respond() (../screens.ts) turns the outcome into a
 * screen.
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable.
 */
import { submitDeviceLogin } from '../../../_oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-login';
import { deviceLoginSubmissionOf } from '../../../_oidc-provider/features/device-authorization-grant/request';
import { signingKeysUnavailable } from '../../../_oidc-provider/http';
import { dependencies } from '../../../_oidc-provider/provider';
import { respond } from '../screens';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * エンドユーザーをログインさせ、承認画面を返す。
 *
 * `POST /device/login` の処理である。
 * `submitDeviceLogin()` が、`user_code`、バインディング Cookie、`csrf_token`、認証情報（ユーザー名とパスワード）の順に確かめ、`respond()` がその結果を画面にする。
 * `user_code` が未知、期限切れ、使用済みのどれかなら、ユーザーコードの入力フォームを 400 で返す。
 * バインディング Cookie か `csrf_token` がないか一致しなければ、403 の OP のエラーページを返す。
 * 認証情報が誤っていれば残りの試行回数を添えたログインフォームを、上限に達すると 429 のエラーページを返す。
 * 成功すると、デバイスの承認画面を、セッションの Cookie を付けて返す。
 *
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 *
 * @spec RFC 8628 §3.3
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return signingKeysUnavailable();
  return respond(await submitDeviceLogin(deps, await deviceLoginSubmissionOf(request)));
}
