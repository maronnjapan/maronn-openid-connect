import type { ProviderRequest } from '../../http';

export function introspectionAcceptOf(request: ProviderRequest): string | null {
  return request.headers.accept ?? null;
}
