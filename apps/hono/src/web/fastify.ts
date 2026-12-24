import { validateHeaderValue } from 'node:http';
import type { FastifyInstance, FastifyReply, FastifyRequest, HTTPMethods } from 'fastify';
import { createProvider, type OidcProviderAppOptions } from '../oidc-provider/app.js';
import type { ProviderRequest, ProviderResponse } from '../oidc-provider/http.js';

export type ApplyOidcOptions = OidcProviderAppOptions;

const METHODS: HTTPMethods[] = ['DELETE', 'GET', 'HEAD', 'OPTIONS', 'PATCH', 'POST', 'PUT'];

export async function applyOidc(app: FastifyInstance, options: ApplyOidcOptions): Promise<void> {
  const provider = createProvider(options);
  await app.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser('*', { parseAs: 'buffer' }, (_request, body, done) => {
      done(null, body);
    });
    for (const route of provider.routes) {
      scope.route({
        method: METHODS,
        url: route.path,
        exposeHeadRoute: false,
        handler: async (request, reply) =>
          sendResponse(reply, await provider.handle(route, toProviderRequest(request))),
      });
    }
  });
}

function toProviderRequest(request: FastifyRequest): ProviderRequest {
  return {
    method: request.method,
    query: new URL(request.originalUrl, 'http://localhost').search,
    headers: Object.fromEntries(Object.entries(request.headers).map(([name, value]) => [name, value?.toString()])),
    readBody: async () => (Buffer.isBuffer(request.body) ? new TextDecoder().decode(request.body) : ''),
  };
}

function sendResponse(reply: FastifyReply, { status, headers, cookies, body }: ProviderResponse): FastifyReply {
  for (const [name, value] of [...Object.entries(headers), ...cookies.map((cookie) => ['Set-Cookie', cookie] as const)]) validateHeaderValue(name, value);
  reply.status(status).headers(headers);
  if (cookies.length > 0) reply.header('Set-Cookie', cookies);
  return reply.send(body ? Buffer.from(body) : undefined);
}
