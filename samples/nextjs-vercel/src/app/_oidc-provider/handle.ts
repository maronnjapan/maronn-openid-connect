import { loginMethodViewsFor } from './app';
import type { EndpointInput, ProviderRoute } from './endpoints/handler';
import { serveRoute } from './endpoints/serve';
import type { ProviderRequest, ProviderResponse } from './http';
import { renderPage, type PageAnswer, type PageInput, type ProviderPage } from './pages/react-page';
import { corsOrigins, dependencies, edge, options } from './provider';

const loginMethodViews = loginMethodViewsFor(options);

export function handleRequest(route: ProviderRoute, request: ProviderRequest): Promise<ProviderResponse> {
  return serveRoute(route, request, { corsOrigins, inputOf: () => inputOf(request) });
}

export async function handlePage(
  page: ProviderPage,
  request: ProviderRequest,
  Script: PageInput['Script'],
): Promise<PageAnswer> {
  const input = await inputOf(request);
  return renderPage(page, input && { ...input, loginMethodViews, Script });
}

async function inputOf(request: ProviderRequest): Promise<EndpointInput | undefined> {
  const deps = await dependencies();
  return deps && { request, deps, edge };
}
