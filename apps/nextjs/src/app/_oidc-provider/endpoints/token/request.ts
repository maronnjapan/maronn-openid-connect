import type { ProviderRequest } from '../../http';
import type { TokenRequestInput } from './steps/parse-request';

export async function tokenRequestOf(request: ProviderRequest): Promise<TokenRequestInput> {
  return {
    contentType: request.headers['content-type'] ?? null,
    authorization: request.headers.authorization ?? null,
    body: await request.readBody().catch(() => null),
  };
}
