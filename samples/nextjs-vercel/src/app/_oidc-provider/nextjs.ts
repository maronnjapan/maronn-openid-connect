import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import Script from 'next/script';
import type { ProviderRoute } from './endpoints/handler';
import { handlePage, handleRequest } from './handle';
import type { ProviderRequest, ProviderResponse } from './http';
import type { ProviderPage } from './pages/react-page';

export type RouteHandler = (request: Request) => Promise<Response>;

export type RouteHandlers<Route extends ProviderRoute> = Readonly<
  Record<keyof Route['handlers'] | (Route extends { cors: string } ? 'OPTIONS' : never), RouteHandler>
>;

export interface PageProps {
  searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}

export function routeHandlers<const Route extends ProviderRoute>(route: Route): RouteHandlers<Route> {
  const handler: RouteHandler = async (request) => toNextResponse(await handleRequest(route, toProviderRequest(request)));
  const methods = [...Object.keys(route.handlers), ...(route.cors === undefined ? [] : ['OPTIONS'])];
  return Object.fromEntries(methods.map((method) => [method, handler])) as RouteHandlers<Route>;
}

export function pageComponent(page: ProviderPage): (props: PageProps) => Promise<ReactNode> {
  return async function Page({ searchParams }) {
    const request = toPageRequest(await headers(), await searchParams);
    const { status, screen, redirectTo } = await handlePage(page, request, Script);
    if (redirectTo !== undefined) redirect(redirectTo);
    return status === 404 ? notFound() : screen;
  };
}

function toProviderRequest(request: Request): ProviderRequest {
  return {
    method: request.method,
    query: new URL(request.url).search,
    headers: Object.fromEntries(request.headers),
    readBody: () => request.text(),
  };
}

function toPageRequest(requestHeaders: Headers, query: Awaited<PageProps['searchParams']>): ProviderRequest {
  const parameters = Object.entries(query).flatMap(([name, value]) => [value ?? []].flat().map((item) => [name, item]));
  return {
    method: 'GET',
    query: new URLSearchParams(parameters).toString(),
    headers: Object.fromEntries(requestHeaders),
    readBody: async () => '',
  };
}

function toNextResponse({ status, headers, cookies, body }: ProviderResponse): Response {
  const response = new Response(body, { status });
  for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
  for (const cookie of cookies) response.headers.append('Set-Cookie', cookie);
  return response;
}
