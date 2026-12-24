import type { ProviderRequest } from '../../http.js';
import type { DpopProofInput } from './proof.js';

export function dpopProofOf(request: ProviderRequest): DpopProofInput {
  return { dpop: request.headers.dpop ?? null, method: request.method };
}
