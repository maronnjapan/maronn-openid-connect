import type { ComponentType, ReactNode } from 'react';
import type { EndpointInput } from '../endpoints/handler';
import type { LoginMethodView } from '../endpoints/login/login-method-view';
import { ErrorView } from '../error-view';
import type { ProviderRequest } from '../http';

export interface PageInput extends EndpointInput {
  loginMethodViews: readonly LoginMethodView[];
  Script: ComponentType<{ src: string }>;
}

export interface PageRedirect {
  redirectTo: string;
}

export interface ProviderPage {
  path: string;
  render: (input: PageInput) => Promise<ReactNode | PageRedirect | undefined>;
}

export interface PageAnswer {
  status: 200 | 307 | 404 | 503;
  screen?: ReactNode;
  redirectTo?: string;
}

export function redirectFromPage(issuer: string, path: string, request: ProviderRequest): PageRedirect {
  return { redirectTo: pageUrl(issuer, path, request) };
}

export function pageUrl(issuer: string, path: string, request: ProviderRequest): string {
  const url = new URL(path, issuer);
  url.search = new URLSearchParams(request.query).toString();
  return url.toString();
}

export async function renderPage(page: ProviderPage, input: PageInput | undefined): Promise<PageAnswer> {
  if (input === undefined) {
    return { status: 503, screen: <ErrorView error="server_error" description="Failed to load signing key" /> };
  }
  const screen = await page.render(input);
  if (screen === undefined) return { status: 404 };
  return isPageRedirect(screen) ? { status: 307, redirectTo: screen.redirectTo } : { status: 200, screen };
}

function isPageRedirect(result: ReactNode | PageRedirect): result is PageRedirect {
  return typeof result === 'object' && result !== null && 'redirectTo' in result;
}
