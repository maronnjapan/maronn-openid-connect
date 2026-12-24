import type { ProviderResponse } from '../http.js';

export function withCookies(response: ProviderResponse, cookies: readonly string[]): ProviderResponse {
  return { ...response, cookies: [...response.cookies, ...cookies] };
}

export function redirectWithCookies(
  location: string,
  cookies: readonly string[] = [],
  status = 302,
): ProviderResponse {
  return { status, headers: { Location: location }, cookies, body: null };
}
