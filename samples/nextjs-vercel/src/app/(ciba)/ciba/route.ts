/**
 * EXPERIMENTAL — CIBA authentication device UI, entry (CIBA Core 1.0 §7.1).
 *
 * CIBA leaves the authentication device — how the user is reached and how they
 * authenticate — outside the specification. This UI is an OP-hosted page the
 * user visits themselves: sign in at /ciba, review the pending requests
 * addressed to you (client, scopes, binding_message), approve or deny. The
 * consumption device learns the outcome only by polling the token endpoint.
 *
 * The handler holds no logic: the prepare-device step decides what to show
 * and reports it as an outcome, and respond() (screens.ts) turns the outcome
 * into a screen.
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable.
 */
import { prepareCibaDevice } from '../../_oidc-provider/features/ciba/endpoints/ciba/steps/prepare-device';
import { cibaDeviceRequestOf } from '../../_oidc-provider/features/ciba/request';
import { signingKeysUnavailable } from '../../_oidc-provider/http';
import { dependencies } from '../../_oidc-provider/provider';
import { respond } from './screens';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * 保留中の一覧か、ログインフォームを返す。
 *
 * `GET /ciba` の処理である。
 * OP のセッションがあれば、そのユーザー宛ての保留中のリクエストの一覧を返す。
 * セッションがなければ、ログインフォームを、このブラウザに結び付けるバインディング Cookie を付けて返す。
 * どちらにするかは `prepareCibaDevice()` が決め、`respond()` がその結果を画面にする。
 *
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 */
export async function GET(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return signingKeysUnavailable();
  return respond(await prepareCibaDevice(deps, cibaDeviceRequestOf(request)));
}
