/**
 * EXPERIMENTAL — the origin check of the check_session_iframe (OpenID Connect
 * Session Management 1.0 §3.2).
 *
 * Generated because the OP was created with `--enable session-management`.
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable: it may change in a
 * breaking way between releases. Do not build production code on it without
 * pinning the version.
 *
 * The script of the page of ../route.ts asks here whether the origin of a
 * message is the origin of a redirect_uri of the client. The check-message-origin
 * step decides; this handler only hands it the values of the request (the
 * mapper of the feature's request.ts) and answers 204 or 403, which no cache
 * may keep (Cache-Control: no-store).
 */
import { checkMessageOrigin } from '../../../../_oidc-provider/features/session-management/endpoints/check-session/steps/check-message-origin';
import { originCheckInputOf } from '../../../../_oidc-provider/features/session-management/request';
import { signingKeysUnavailable } from '../../../../_oidc-provider/http';
import { dependencies } from '../../../../_oidc-provider/provider';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * メッセージの送り主のオリジンがクライアントの redirect_uri のオリジンなら 204 を、そうでなければ 403 を返す。
 *
 * クライアントの redirect_uri が変わったときに古い答えを使わせないように、保存を禁じるヘッダーを付ける。
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 *
 * @spec OpenID Connect Session Management 1.0 §3.2
 */
export async function GET(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return signingKeysUnavailable();
  const expected = await checkMessageOrigin(deps, originCheckInputOf(request));
  return new Response(null, { status: expected ? 204 : 403, headers: { 'Cache-Control': 'no-store' } });
}
