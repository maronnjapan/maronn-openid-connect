/**
 * EXPERIMENTAL — device verification UI, step 1 (RFC 8628 §3.3).
 *
 * The End-User opens /device on a second device and types the user_code the
 * first device shows. On a match the submit-user-code step binds the
 * verification to this browser: the user_code is known to whoever started the
 * flow — possibly an attacker — so a CSRF token on the record alone would be
 * no defense. The binding cookie minted there is what every later step
 * requires (see buildDeviceBindingCookie() in
 * _oidc-provider/features/device-authorization-grant/cookies.ts for the full
 * model).
 *
 * The handlers hold no logic: the step reports what happened as an outcome,
 * and respond() (screens.ts) turns the outcome into a screen.
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable.
 */
import { submitDeviceUserCode } from '../../_oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-user-code';
import { deviceUserCodeSubmissionOf } from '../../_oidc-provider/features/device-authorization-grant/request';
import { signingKeysUnavailable } from '../../_oidc-provider/http';
import { dependencies } from '../../_oidc-provider/provider';
import { respond, verificationScreen } from './screens';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * ユーザーコードの入力フォームを HTML で返す。
 *
 * ログインを求めず、何も書き込まない。
 * クエリの `user_code`（`verification_uri_complete` に付いている）は入力欄に入れるだけで、照合はフォームを送信するまで行わない。
 * そのため、`verification_uri_complete` を開いただけでは、コードが使われることも、コードがあるかどうかがわかることもない。
 *
 * 署名鍵を使えないときは、ほかのエンドポイントと同じく 503 の `server_error` で応答する。
 *
 * @spec RFC 8628 §3.3
 * @spec RFC 8628 §3.3.1
 */
export async function GET(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return signingKeysUnavailable();
  return verificationScreen(new URL(request.url).searchParams.get('user_code') ?? '');
}

/**
 * ユーザーコードを照合し、ログインか承認の画面を返す。
 *
 * `POST /device` の処理である。
 * `submitDeviceUserCode()` が、送られた `user_code` を保留中のレコードと照合し、`respond()` がその結果を画面にする。
 * 一致しなければ、照合に失敗した旨を添えた入力フォームを 400 で返す。
 * 一致すれば、OP のセッションがあれば承認画面を、なければログインフォームを、どちらもこのブラウザに結び付けるバインディング Cookie を付けて返す。
 *
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 *
 * @spec RFC 8628 §3.3
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return signingKeysUnavailable();
  return respond(await submitDeviceUserCode(deps, await deviceUserCodeSubmissionOf(request)));
}
