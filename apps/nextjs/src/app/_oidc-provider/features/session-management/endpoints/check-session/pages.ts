/**
 * The check_session_iframe of OpenID Connect Session Management 1.0 (§3.2),
 * screen routing layer.
 *
 * GET /session/check is the page an RP embeds in a hidden iframe; its script
 * asks GET /session/check/origin whether a message came from the origin of a
 * redirect_uri of the client. What to answer is the steps of steps/
 * (renderCheckSessionPage() and checkMessageOrigin(), one box each of
 * `maronn-oidc graph --detail steps --endpoint check-session`); this file
 * only hands them the dependencies and the values of the request (the mapper
 * of ../../request.ts) and turns their answer into HTTP. Neither answer may be
 * stored (Cache-Control: no-store), and the page sets no header that keeps
 * another site from framing it (X-Frame-Options, CSP frame-ancestors).
 *
 * The file is named pages.ts, not page.ts: the editor plugin of Next.js
 * takes every page.* below app/ for a page of the App Router, and reports the
 * exports of this one as errors.
 */
import { toResponse, type EndpointInput, type ProviderResponse, type ProviderRoute } from '../../../../endpoints/handler';
import { originCheckInputOf } from '../../request';
import { checkMessageOrigin } from './steps/check-message-origin';
import { renderCheckSessionPage } from './steps/render-check-session-page';

export const checkSessionRoute = { path: '/session/check', handlers: { GET: handleCheckSessionPage } } satisfies ProviderRoute;
export const checkSessionOriginRoute = { path: '/session/check/origin', handlers: { GET: handleOriginCheck } } satisfies ProviderRoute;

/**
 * check_session_iframe のページを、保存を禁じるヘッダーを付けて返す。
 *
 * どのサイトのページにも埋め込めるように、`X-Frame-Options` も CSP の `frame-ancestors` も付けない。
 *
 * @spec OpenID Connect Session Management 1.0 §3.2
 */
async function handleCheckSessionPage(): Promise<ProviderResponse> {
  // [render-check-session-page] check_session_iframe のページを返す — OpenID Connect Session Management 1.0 §3.2
  const page = renderCheckSessionPage();

  return toResponse({
    status: 200,
    text: page,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/**
 * メッセージの送り主のオリジンがクライアントの redirect_uri のオリジンなら 204 を、そうでなければ 403 を返す。
 *
 * クライアントの redirect_uri が変わったときに古い答えを使わせないように、保存を禁じるヘッダーを付ける。
 *
 * @spec OpenID Connect Session Management 1.0 §3.2
 */
async function handleOriginCheck({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  // [check-message-origin] メッセージの送り主がクライアントのオリジンかを確かめる — OpenID Connect Session Management 1.0 §3.2
  const expected = await checkMessageOrigin(deps, originCheckInputOf(request));

  return toResponse({ status: expected ? 204 : 403, headers: { 'Cache-Control': 'no-store' } });
}
