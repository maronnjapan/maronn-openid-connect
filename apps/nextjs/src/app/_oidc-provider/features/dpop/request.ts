import type { ProviderRequest } from '../../http';
import type { DpopProofInput } from './proof';

export function dpopProofOf(request: ProviderRequest): DpopProofInput {
  return { dpop: request.headers.dpop ?? null, method: request.method };
}
