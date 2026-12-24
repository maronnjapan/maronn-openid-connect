import type { EndpointResponse } from '../../../../endpoints/response.js';

export interface RevocationEndpointResponse {
  status: number;
  body: object;
  headers?: Record<string, string>;
}

export class RevocationEndpointError extends Error {
  constructor(readonly response: RevocationEndpointResponse) {
    const details = response.body as { error?: unknown; error_description?: unknown };
    super(String(details.error_description ?? details.error ?? 'revocation endpoint error'));
    this.name = 'RevocationEndpointError';
  }
}

export function noStore(response: EndpointResponse): EndpointResponse {
  return { ...response, headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache', ...response.headers } };
}
