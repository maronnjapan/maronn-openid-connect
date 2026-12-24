import { toResponse, type EndpointInput, type ProviderResponse, type ProviderRoute } from '../../../../endpoints/handler.js';
import { originCheckInputOf } from '../../request.js';
import { checkMessageOrigin } from './steps/check-message-origin.js';
import { renderCheckSessionPage } from './steps/render-check-session-page.js';

export const checkSessionRoute = { path: '/session/check', handlers: { GET: handleCheckSessionPage } } satisfies ProviderRoute;
export const checkSessionOriginRoute = { path: '/session/check/origin', handlers: { GET: handleOriginCheck } } satisfies ProviderRoute;

async function handleCheckSessionPage(): Promise<ProviderResponse> {
  // [render-check-session-page] check_session_iframe のページを返す — OpenID Connect Session Management 1.0 §3.2
  const page = renderCheckSessionPage();

  return toResponse({
    status: 200,
    text: page,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

async function handleOriginCheck({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  // [check-message-origin] メッセージの送り主がクライアントのオリジンかを確かめる — OpenID Connect Session Management 1.0 §3.2
  const expected = await checkMessageOrigin(deps, originCheckInputOf(request));

  return toResponse({ status: expected ? 204 : 403, headers: { 'Cache-Control': 'no-store' } });
}
