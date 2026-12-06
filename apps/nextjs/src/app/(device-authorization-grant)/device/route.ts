/**
 * EXPERIMENTAL — device verification UI, step 1 (RFC 8628 §3.3).
 *
 * The End-User opens /device on a second device and types the user_code the
 * first device shows. On a match this step binds the verification to this
 * browser: the user_code is known to whoever started the flow — possibly an
 * attacker — so a CSRF token on the record alone would be no defense. The
 * binding cookie minted here is what every later step requires (see
 * buildDeviceBindingCookie() in
 * _oidc-provider/features/device-authorization-grant/cookies.ts for the full
 * model).
 *
 * The step, submitDeviceUserCode() of
 * _oidc-provider/features/device-authorization-grant/endpoints/device/steps/,
 * is the one the routers of Hono, Express and Fastify call; respondToDevice()
 * of screens.ts turns its outcome into the next screen.
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable.
 */
import type { NextRequest } from 'next/server';
import { deviceCookiesOf } from '../../_oidc-provider/features/device-authorization-grant/endpoints/device/request';
import { submitDeviceUserCode } from '../../_oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-user-code';
import { readFormFields, signingKeysUnavailable } from '../../_oidc-provider/http';
import { dependencies } from '../../_oidc-provider/provider';
import { respondToDevice, verificationScreen } from './screens';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * ユーザーコードの入力フォームを HTML で返す。
 *
 * ログインを求めず、何も書き込まない。
 * クエリの `user_code`（`verification_uri_complete` に付いている）は入力欄に入れるだけで、照合はフォームを送信するまで行わない。
 * そのため、`verification_uri_complete` を開いただけでは、コードが使われることも、コードがあるかどうかがわかることもない。
 * 署名鍵を読めないときは、ほかのエンドポイントと同じく、フォームを返さずに 503 の `server_error` で応答する。
 *
 * @spec RFC 8628 §3.3
 * @spec RFC 8628 §3.3.1
 */
export async function GET(request: NextRequest): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return signingKeysUnavailable();
  return verificationScreen(request.nextUrl.searchParams.get('user_code') ?? '');
}

/**
 * ユーザーコードを照合し、ログインか承認の画面を返す。
 *
 * `POST /device` の処理である。
 * 照合とバインディングは Hono などと同じステップ `submitDeviceUserCode()` が行い、その結果を `respondToDevice()` が画面にする。
 * 送られた `user_code` が保留中のレコードに一致しなければ、照合に失敗した旨を添えた入力フォームを 400 で返す。
 * 一致すれば、バインディングの秘密の値と CSRF トークンを作り直してレコードに保存し、秘密の値をバインディング Cookie にしてこのブラウザに渡す。
 * OP のセッションがあれば承認画面を、なければログインフォームを、どちらもバインディング Cookie を付けて返す。
 * 署名鍵を読めないときは、フォームを読まずに 503 の `server_error` で応答する。
 *
 * @spec RFC 8628 §3.3
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return signingKeysUnavailable();
  const submittedUserCode = String((await readFormFields(request)).get('user_code') ?? '');
  return respondToDevice(await submitDeviceUserCode(deps, deviceCookiesOf(request), submittedUserCode));
}
