/** @jsxImportSource hono/jsx */
import type { AuthorizationResponse } from '../endpoints/authorize/response-mode.js';
import type { ProviderResponse } from '../http.js';
import { renderView, type Views } from '../views.js';
import { redirectWithCookies, withCookies } from './respond.js';

export async function respondToClient(
  views: Views,
  response: AuthorizationResponse,
  cookies: readonly string[] = [],
): Promise<ProviderResponse> {
  if (response.method === 'redirect') {
    return redirectWithCookies(response.location, cookies);
  }
  // [^pages.authorization-response.1]
  const page = await renderView(<views.formPostPage action={response.action} fields={response.fields} />, {
    headers: { 'Cache-Control': 'no-cache, no-store', Pragma: 'no-cache' },
  });
  return withCookies(page, cookies);
}
