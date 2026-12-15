/**
 * EXPERIMENTAL — check_session_iframe (OpenID Connect Session Management 1.0
 * §3.2).
 *
 * Generated because the OP was created with `--enable session-management`.
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable: it may change in a
 * breaking way between releases. Do not build production code on it without
 * pinning the version.
 *
 * GET /session/check is the page an RP embeds in a hidden iframe; its script
 * asks GET /session/check/origin (origin/route.ts) whether a message came from
 * the origin of a redirect_uri of the client. The page is the
 * render-check-session-page step; this handler only turns it into HTTP. No
 * cache may keep it (Cache-Control: no-store), and it sets no header that
 * keeps another site from framing it (X-Frame-Options, CSP frame-ancestors).
 */
import { renderCheckSessionPage } from '../../../_oidc-provider/features/session-management/endpoints/check-session/steps/render-check-session-page';
import { signingKeysUnavailable } from '../../../_oidc-provider/http';
import { dependencies } from '../../../_oidc-provider/provider';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * check_session_iframe のページを、保存を禁じるヘッダーを付けて返す。
 *
 * どのサイトのページにも埋め込めるように、`X-Frame-Options` も CSP の `frame-ancestors` も付けない。
 * 署名鍵を使えないときは、ほかのエンドポイントと同じく、ページを返さずに 503 の `server_error` で応答する。
 *
 * @spec OpenID Connect Session Management 1.0 §3.2
 */
export async function GET(): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return signingKeysUnavailable();
  return new Response(renderCheckSessionPage(), {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
