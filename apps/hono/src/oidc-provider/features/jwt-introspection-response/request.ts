import type { ProviderRequest } from '../../http.js';

export function introspectionAcceptOf(request: ProviderRequest): string | null {
  return request.headers.accept ?? null;
}
