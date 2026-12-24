export interface ParEndpointResponse {
  status: number;
  body: object;
  headers?: Record<string, string>;
}

export class ParEndpointError extends Error {
  constructor(readonly response: ParEndpointResponse) {
    const details = (response.body ?? {}) as { error?: unknown; error_description?: unknown };
    super(String(details.error_description ?? details.error ?? 'pushed authorization request endpoint error'));
    this.name = 'ParEndpointError';
  }
}
