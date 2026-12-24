import type { ProviderRequest } from '../../http.js';
import type { PushedAuthorizationRequestInput } from './endpoints/par/steps/parse-request.js';

export async function pushedAuthorizationRequestOf(request: ProviderRequest): Promise<PushedAuthorizationRequestInput> {
  return {
    contentType: request.headers['content-type'] ?? null,
    authorization: request.headers.authorization ?? null,
    body: await request.readBody().catch(() => null),
  };
}
