import type { ProviderRequest } from '../../http';
import type { RevocationRequestInput } from './endpoints/revocation/steps/parse-request';

export async function revocationRequestOf(request: ProviderRequest): Promise<RevocationRequestInput> {
  return {
    contentType: request.headers['content-type'] ?? null,
    authorization: request.headers.authorization ?? null,
    body: await request.readBody().catch(() => null),
  };
}
