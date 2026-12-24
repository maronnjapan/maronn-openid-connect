import type { ProviderRequest } from '../../http.js';
import type { ProviderEdge } from '../../edge.js';
import type { SessionRequestInput } from '../../session.js';
import type { RawAuthorizationRequest } from './steps/parse-request.js';

export async function rawAuthorizationRequestOf(request: ProviderRequest): Promise<RawAuthorizationRequest> {
  return {
    method: request.method,
    contentType: request.headers['content-type'] ?? null,
    query: request.query,
    body: request.method === 'POST' ? await request.readBody().catch(() => null) : null,
  };
}

export function sessionRequestInputOf(request: ProviderRequest, edge: ProviderEdge): SessionRequestInput {
  return { ...edge.customSessionRequestInputOf(request), cookie: request.headers.cookie ?? null };
}
