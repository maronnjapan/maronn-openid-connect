/**
 * EXPERIMENTAL — CIBA authentication device UI, entry (CIBA Core 1.0 §7.1).
 *
 * CIBA leaves the authentication device — how the user is reached and how they
 * authenticate — outside the specification. This UI is an OP-hosted page the
 * user visits themselves: sign in at /ciba, review the pending requests
 * addressed to you (client, scopes, binding_message), approve or deny. The
 * consumption device learns the outcome only by polling the token endpoint.
 *
 * The step, prepareCibaDevice() of
 * _oidc-provider/features/ciba/endpoints/ciba/steps/, is the one the routers
 * of Hono, Express and Fastify call; respondToCiba() of ./screens.ts turns its
 * outcome into the next screen.
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable.
 */
import { cibaCookiesOf } from '../../_oidc-provider/features/ciba/endpoints/ciba/request';
import { prepareCibaDevice } from '../../_oidc-provider/features/ciba/endpoints/ciba/steps/prepare-device';
import { signingKeysUnavailable } from '../../_oidc-provider/http';
import { dependencies } from '../../_oidc-provider/provider';
import { respondToCiba } from './screens';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * 保留中の一覧か、ログインフォームを返す。
 *
 * `GET /ciba` の処理である。
 * 決めるのは Hono などと同じステップ `prepareCibaDevice()` で、その結果を `respondToCiba()` が画面にする。
 * `Cookie` ヘッダーが示す OP のセッションがストアにあれば、そのユーザー宛ての保留中のリクエストの一覧を返す。
 * セッションがなければ、ログイントランザクションを作ってストアに保存し、そのログインフォームを、このブラウザに結び付けるバインディング Cookie を付けて返す。
 * 署名鍵を読めないときは、トランザクションを作らずに 503 の `server_error` で応答する。
 *
 * 隠しフィールドの `csrf_token` だけでは、ログイン CSRF を防げない。
 * 攻撃者は自分で開いたフォームから、有効なトランザクション ID と `csrf_token` の組を手に入れられるためである。
 * そこで、フォームの送信にはこのブラウザのバインディング Cookie も求める（`_oidc-provider/features/ciba/cookies.ts` の `buildCibaLoginBindingCookie()` を参照）。
 *
 * @spec CIBA Core 1.0 §7.1
 */
export async function GET(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return signingKeysUnavailable();
  return respondToCiba(await prepareCibaDevice(deps, cibaCookiesOf(request)));
}
