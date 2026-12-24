export interface IntrospectionEndpointResponse {
  status: number;
  body?: object;
  text?: string;
  headers?: Record<string, string>;
}

export class IntrospectionEndpointError extends Error {
  constructor(readonly response: IntrospectionEndpointResponse) {
    const details = (response.body ?? {}) as { error?: unknown; error_description?: unknown };
    super(String(details.error_description ?? details.error ?? 'introspection endpoint error'));
    this.name = 'IntrospectionEndpointError';
  }
}
