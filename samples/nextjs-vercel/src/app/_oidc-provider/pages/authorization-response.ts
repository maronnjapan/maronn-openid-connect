import type { AuthorizationResponse } from '../endpoints/authorize/response-mode';
import type { ProviderResponse } from '../http';
import { formPostPage } from './html';
import { redirectWithCookies, withCookies } from './respond';

export function respondToClient(response: AuthorizationResponse, cookies: readonly string[] = []): ProviderResponse {
  if (response.method === 'redirect') {
    return redirectWithCookies(response.location, cookies);
  }
  return withCookies(formPostPage(response.action, response.fields), cookies);
}
