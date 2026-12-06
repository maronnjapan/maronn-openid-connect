/**
 * EXPERIMENTAL — device verification UI, step 2: sign in (RFC 8628 §3.3).
 *
 * Binding first, then CSRF, then credentials: the binding proves this is the
 * browser that submitted the user_code, and it must gate the step that would
 * otherwise let a forged POST plant an OP session in the victim's browser
 * (login CSRF).
 *
 * The step, submitDeviceLogin() of
 * _oidc-provider/features/device-authorization-grant/endpoints/device/steps/,
 * is the one the routers of Hono, Express and Fastify call; respondToDevice()
 * of ../screens.ts turns its outcome into the next screen.
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable.
 */
import { deviceCookiesOf } from '../../../_oidc-provider/features/device-authorization-grant/endpoints/device/request';
import { submitDeviceLogin } from '../../../_oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-login';
import { readFormFields, signingKeysUnavailable } from '../../../_oidc-provider/http';
import { dependencies } from '../../../_oidc-provider/provider';
import { respondToDevice } from '../screens';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * エンドユーザーをログインさせ、承認画面を返す。
 *
 * `POST /device/login` の処理で、`user_code`、バインディング Cookie、`csrf_token`、認証情報（ユーザー名とパスワード）の順に確かめる。
 * 確かめるのは Hono などと同じステップ `submitDeviceLogin()` で、その結果を `respondToDevice()` が画面にする。
 * バインディング Cookie は、このブラウザが `user_code` を送信したブラウザであることを示す。
 * 偽造された POST で被害者のブラウザに OP のセッションが作られるのを防ぐため、認証情報より前に確かめる。
 *
 * `user_code` が未知、期限切れ、使用済みのどれかなら、ユーザーコードの入力フォームを 400 で返す。
 * バインディング Cookie か `csrf_token` がないか一致しなければ、403 の OP のエラーページを返す。
 * 認証情報が誤っていれば、残りの試行回数を添えたログインフォームを返す。
 * 上限に達するとデバイスのリクエストを拒否の状態にし、429 のエラーページを返す。
 * 成功すると新しい ID の OP のセッションを保存し、デバイスの承認画面を、セッションの Cookie を付けて返す。
 * 署名鍵を読めないときは、フォームを読まずに 503 の `server_error` で応答する。
 *
 * @spec RFC 8628 §3.3
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return signingKeysUnavailable();
  const form = await readFormFields(request);
  return respondToDevice(
    await submitDeviceLogin(deps, deviceCookiesOf(request), {
      userCode: String(form.get('user_code') ?? ''),
      csrfToken: String(form.get('csrf_token') ?? ''),
      username: String(form.get('username') ?? ''),
      password: String(form.get('password') ?? ''),
    }),
  );
}
