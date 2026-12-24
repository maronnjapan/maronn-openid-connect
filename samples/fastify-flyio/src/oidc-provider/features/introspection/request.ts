import type { ProviderRequest } from '../../http.js';
import type { IntrospectionRequestInput } from './endpoints/introspection/steps/parse-request.js';

export async function introspectionRequestOf(request: ProviderRequest): Promise<IntrospectionRequestInput> {
  return {
    contentType: request.headers['content-type'] ?? null,
    authorization: request.headers.authorization ?? null,
    body: await request.readBody().catch(() => null),
  };
}
