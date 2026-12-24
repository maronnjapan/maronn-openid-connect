import type { EndpointResponse } from '../../../../endpoints/response.js';

export interface DeviceAuthorizationEndpointResponse {
  status: number;
  body: object;
  headers?: Record<string, string>;
}

export class DeviceAuthorizationEndpointError extends Error {
  constructor(readonly response: DeviceAuthorizationEndpointResponse) {
    const details = (response.body ?? {}) as { error?: unknown; error_description?: unknown };
    super(String(details.error_description ?? details.error ?? 'device authorization endpoint error'));
    this.name = 'DeviceAuthorizationEndpointError';
  }
}

export function noStore(response: EndpointResponse): EndpointResponse {
  // [^device-authorization-grant.device-authorization.response.1]
  return { ...response, headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache', ...response.headers } };
}
