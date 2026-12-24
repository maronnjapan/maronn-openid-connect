import type { TokenRequestParams } from '../../core/index.js';

export type TokenRequestBody = TokenRequestParams & Record<string, string>;

export interface TokenEndpointResponse {
  status: number;
  body: object;
  headers?: Record<string, string>;
}

export class TokenEndpointError extends Error {
  constructor(readonly response: TokenEndpointResponse) {
    const details = response.body as { error?: unknown; error_description?: unknown };
    super(String(details.error_description ?? details.error ?? 'token endpoint error'));
    this.name = 'TokenEndpointError';
  }
}
