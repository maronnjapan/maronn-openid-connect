/**
 * EXPERIMENTAL — device verification UI, step 3: approve or deny
 * (RFC 8628 §3.3).
 *
 * The only state-changing step of the UI, so it demands all three: an OP
 * session, the binding cookie, and the csrf_token. The device learns the
 * outcome by polling the token endpoint.
 *
 * The step, submitDeviceDecision() of
 * _oidc-provider/features/device-authorization-grant/endpoints/device/steps/,
 * is the one the routers of Hono, Express and Fastify call; respondToDevice()
 * of ../screens.ts turns its outcome into the next screen.
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable.
 */
import { deviceCookiesOf } from '../../../_oidc-provider/features/device-authorization-grant/endpoints/device/request';
import { submitDeviceDecision } from '../../../_oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-decision';
import { readFormFields, signingKeysUnavailable } from '../../../_oidc-provider/http';
import { dependencies } from '../../../_oidc-provider/provider';
import { respondToDevice } from '../screens';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * 承認か拒否をレコードに記録し、完了画面を返す。
 *
 * `POST /device/approve` で送られた `user_code` のデバイスについて、エンドユーザーの決定（`decision`）を記録する。
 * 記録するのは Hono などと同じステップ `submitDeviceDecision()` で、その結果を `respondToDevice()` が画面にする。
 * デバイスの承認と拒否を決める処理なので、OP のセッション、バインディング Cookie、`csrf_token` の 3 つをすべて求める。
 *
 * `decision` が `approve` なら、保留中のレコードを `approved` にしてセッションのサブジェクト、`auth_time`、新しいグラント ID を記録し、スコープを `resolveGrantableScopes()` で絞って保存する。
 * 同意とグラントも記録する。
 * `approve` 以外の値は、すべて拒否として扱い、レコードを `denied` にする。
 * どちらの場合も、バインディング Cookie を消す Cookie を付けて、デバイスに戻るよう伝える完了画面を返す。
 * デバイスは、次のポーリングで `/token` からトークンか `access_denied` を受け取る。
 *
 * `user_code` が未知、期限切れ、使用済みのどれかなら、ユーザーコードの入力フォームを 400 で返す。
 * OP のセッションがなければ 401、バインディング Cookie か `csrf_token` がないか一致しなければ 403 の OP のエラーページを返す。
 * 承認か拒否の前にレコードが決定済みになっていたときは、400 のエラーページを返す。
 * 署名鍵を読めないときは、フォームを読まずに 503 の `server_error` で応答する。
 *
 * @spec RFC 8628 §3.3
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return signingKeysUnavailable();
  const form = await readFormFields(request);
  return respondToDevice(
    await submitDeviceDecision(deps, deviceCookiesOf(request), {
      userCode: String(form.get('user_code') ?? ''),
      csrfToken: String(form.get('csrf_token') ?? ''),
      decision: String(form.get('decision') ?? ''),
    }),
  );
}
