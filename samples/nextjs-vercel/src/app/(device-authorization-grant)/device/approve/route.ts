/**
 * EXPERIMENTAL — device verification UI, step 3: approve or deny
 * (RFC 8628 §3.3).
 *
 * The only state-changing step of the UI. The handler holds no logic: the
 * submit-decision step demands all three — an OP session, the binding cookie
 * and the csrf_token — records the decision and reports what happened as an
 * outcome; respond() (../screens.ts) turns the outcome into a screen. The
 * device learns the outcome by polling the token endpoint.
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable.
 */
import { submitDeviceDecision } from '../../../_oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-decision';
import { deviceDecisionSubmissionOf } from '../../../_oidc-provider/features/device-authorization-grant/request';
import { signingKeysUnavailable } from '../../../_oidc-provider/http';
import { dependencies } from '../../../_oidc-provider/provider';
import { respond } from '../screens';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * 承認か拒否をレコードに記録し、完了画面を返す。
 *
 * `POST /device/approve` の処理である。
 * `submitDeviceDecision()` が、送られた `user_code` のデバイスについてエンドユーザーの決定（`decision`）を記録し、`respond()` がその結果を画面にする。
 * 承認でも拒否でも、バインディング Cookie を消す Cookie を付けて、デバイスに戻るよう伝える完了画面を返す。
 * `user_code` が未知、期限切れ、使用済みのどれかなら、ユーザーコードの入力フォームを 400 で返す。
 * OP のセッションがなければ 401、バインディング Cookie か `csrf_token` がないか一致しなければ 403、承認か拒否の前にレコードが決定済みになっていたときは 400 の OP のエラーページを返す。
 *
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 *
 * @spec RFC 8628 §3.3
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return signingKeysUnavailable();
  return respond(await submitDeviceDecision(deps, await deviceDecisionSubmissionOf(request)));
}
