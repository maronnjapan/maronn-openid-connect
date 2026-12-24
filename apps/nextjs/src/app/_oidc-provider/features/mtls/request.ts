import type { ProviderRequest } from '../../http';
import type { MtlsRequestInput } from './certificate';

export function mtlsRequestOf(request: ProviderRequest): MtlsRequestInput {
  return { clientCert: request.headers['client-cert'] ?? null, dpop: request.headers.dpop ?? null };
}
