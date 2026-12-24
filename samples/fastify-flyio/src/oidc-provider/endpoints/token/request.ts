import type { ProviderRequest } from '../../http.js';
import type { TokenRequestInput } from './steps/parse-request.js';

export async function tokenRequestOf(request: ProviderRequest): Promise<TokenRequestInput> {
  return {
    contentType: request.headers['content-type'] ?? null,
    authorization: request.headers.authorization ?? null,
    body: await request.readBody().catch(() => null),
  };
}
