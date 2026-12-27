import type { ProviderDependencies } from '../dependencies';
import type { ProviderEdge } from '../edge';
import type { ProviderRequest, ProviderResponse } from '../http';
import type { EndpointResponse, ResponseHeaders } from './response';

export type { ProviderDependencies } from '../dependencies';
export type { ProviderEdge } from '../edge';
export { sessionRequestInputOf } from '../http';
export type { ProviderRequest, ProviderResponse } from '../http';
export type { EndpointResponse, ResponseHeaders } from './response';
export type { TokenBinding } from '../token-binding';

export interface EndpointInput {
  request: ProviderRequest;
  deps: ProviderDependencies;
  edge: ProviderEdge;
}

export type EndpointHandler<Input extends EndpointInput = EndpointInput> = (input: Input) => ProviderResponse | Promise<ProviderResponse>;

export interface ProviderRoute<Input extends EndpointInput = EndpointInput> {
  path: string;
  handlers: {
    readonly GET?: EndpointHandler<Input>;
    readonly POST?: EndpointHandler<Input>;
  };
  cors?: 'protected' | 'public';
}

export function toResponse(response: EndpointResponse, responseHeaders: ResponseHeaders = {}): ProviderResponse {
  const { status, body, text } = response;
  const all = Object.entries({ ...responseHeaders, ...response.headers });
  const cookies = all.filter(([name]) => name.toLowerCase() === 'set-cookie').map(([, value]) => value);
  const headers = Object.fromEntries(all.filter(([name]) => name.toLowerCase() !== 'set-cookie'));
  if (text !== undefined || body === undefined) return { status, headers, cookies, body: text ?? null };
  return { status, headers: { 'Content-Type': 'application/json', ...headers }, cookies, body: JSON.stringify(body) };
}
