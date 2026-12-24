import type { EndpointResponse } from '../../../../endpoints/response.js';

export interface RegistrationEndpointResponse {
  status: number;
  body: object | null;
  headers?: Record<string, string>;
}

export class RegistrationEndpointError extends Error {
  constructor(readonly response: RegistrationEndpointResponse) {
    const details = (response.body ?? {}) as { error?: unknown; error_description?: unknown };
    super(String(details.error_description ?? details.error ?? 'client registration endpoint error'));
    this.name = 'RegistrationEndpointError';
  }
}

export function registrationResponseOf(response: RegistrationEndpointResponse): EndpointResponse {
  const headers = { 'Cache-Control': 'no-store', Pragma: 'no-cache', ...response.headers };
  if (response.body === null) {
    return { status: response.status, headers };
  }
  return { status: response.status, body: response.body, headers };
}
