import type { ProviderResponse } from '../http';
import { redirectWithCookies } from './respond';

export function errorPagePath(error: string, errorDescription?: string): string {
  const query = new URLSearchParams({ error });
  if (errorDescription) query.set('error_description', errorDescription);
  return '/oidc-error?' + query.toString();
}

export function redirectToErrorPage(
  issuer: string,
  error: string,
  errorDescription?: string,
  cookies: readonly string[] = [],
): ProviderResponse {
  return redirectWithCookies(new URL(errorPagePath(error, errorDescription), issuer).toString(), cookies, 303);
}
