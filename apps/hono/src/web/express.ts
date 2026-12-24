import { text } from 'node:stream/consumers';
import type { Express, NextFunction, Request as ExpressRequest, Response as ExpressResponse } from 'express';
import { createProvider, type OidcProviderAppOptions } from '../oidc-provider/app.js';
import type { ProviderRequest, ProviderResponse } from '../oidc-provider/http.js';

export type ApplyOidcOptions = OidcProviderAppOptions;

export function applyOidc(app: Express, options: ApplyOidcOptions): void {
  const provider = createProvider(options);
  for (const route of provider.routes) {
    app.all(route.path, async (req: ExpressRequest, res: ExpressResponse, next: NextFunction) => {
      try {
        sendResponse(res, await provider.handle(route, toProviderRequest(req)));
      } catch (error) {
        next(error);
      }
    });
  }
}

function toProviderRequest(req: ExpressRequest): ProviderRequest {
  if (req.readableDidRead) {
    throw new Error('The body of the request was already read: call applyOidc() before app.use() of a body parser');
  }
  return {
    method: req.method,
    query: new URL(req.originalUrl, 'http://localhost').search,
    headers: Object.fromEntries(Object.entries(req.headers).map(([name, value]) => [name, value?.toString()])),
    readBody: () => text(req),
  };
}

function sendResponse(res: ExpressResponse, { status, headers, cookies, body }: ProviderResponse): void {
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  if (cookies.length > 0) res.setHeader('Set-Cookie', cookies);
  res.status(status).end(body ?? undefined);
}
