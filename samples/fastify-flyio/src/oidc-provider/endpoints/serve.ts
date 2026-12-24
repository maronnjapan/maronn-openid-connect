import { corsHeaders, corsPolicyOf, type CorsOrigins } from '../cors.js';
import type { ProviderRequest, ProviderResponse } from '../http.js';
import { toResponse, type EndpointHandler, type EndpointInput, type ProviderRoute } from './handler.js';

export interface ServeOptions<Input extends EndpointInput> {
  corsOrigins: CorsOrigins;
  inputOf: () => Promise<Input | undefined>;
}

export async function serveRoute<Input extends EndpointInput>(
  route: ProviderRoute<Input>,
  request: ProviderRequest,
  options: ServeOptions<Input>,
): Promise<ProviderResponse> {
  if (route.cors === undefined) return answer(route, request, options);
  const cors = corsHeaders(request, corsPolicyOf(route.cors, options.corsOrigins));
  if (request.method === 'OPTIONS') return toResponse({ status: 204, headers: cors });
  const response = await answer(route, request, options);
  return { ...response, headers: { ...response.headers, ...cors } };
}

async function answer<Input extends EndpointInput>(
  route: ProviderRoute<Input>,
  request: ProviderRequest,
  options: ServeOptions<Input>,
): Promise<ProviderResponse> {
  const handler = handlerFor(route, request.method);
  if (handler === undefined) {
    return toResponse({ status: 405, headers: { Allow: Object.keys(route.handlers).join(', ') } });
  }
  const input = await options.inputOf();
  if (input === undefined) return signingKeysUnavailable();
  const response = await handler(input);
  return request.method === 'HEAD' ? { ...response, body: null } : response;
}

function handlerFor<Input extends EndpointInput>(route: ProviderRoute<Input>, method: string): EndpointHandler<Input> | undefined {
  if (method === 'GET' || method === 'HEAD') return route.handlers.GET;
  if (method === 'POST') return route.handlers.POST;
  return undefined;
}

function signingKeysUnavailable(): ProviderResponse {
  return toResponse({
    status: 503,
    body: { error: 'server_error', error_description: 'Failed to load signing key' },
  });
}
