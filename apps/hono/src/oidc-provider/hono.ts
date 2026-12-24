import type { Context, Hono } from 'hono';
import type { StatusCode } from 'hono/utils/http-status';
import { createProvider, type OidcProviderAppOptions } from './app.js';
import type { ProviderRequest, ProviderResponse } from './http.js';

export type ApplyOidcOptions = OidcProviderAppOptions;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function applyOidc(app: Hono<any>, options: ApplyOidcOptions): void {
  const provider = createProvider(options);
  for (const route of provider.routes) {
    app.all(route.path, async (c) => toHonoResponse(c, await provider.handle(route, toProviderRequest(c))));
  }
}

function toProviderRequest(c: Context): ProviderRequest {
  return {
    method: c.req.method === 'HEAD' ? 'GET' : c.req.method,
    query: new URL(c.req.url).search,
    headers: c.req.header(),
    readBody: () => c.req.text(),
    env: c.env,
  };
}

function toHonoResponse(c: Context, { status, headers, cookies, body }: ProviderResponse): Response {
  for (const [name, value] of Object.entries(headers)) c.header(name, value);
  for (const cookie of cookies) c.header('Set-Cookie', cookie, { append: true });
  return c.newResponse(body, status as StatusCode);
}
