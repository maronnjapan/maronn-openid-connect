import type { ProviderRequest } from '../../http.js';
import type { MtlsRequestInput } from './certificate.js';

export function mtlsRequestOf(request: ProviderRequest): MtlsRequestInput {
  return { clientCert: request.headers['client-cert'] ?? null, dpop: request.headers.dpop ?? null };
}
