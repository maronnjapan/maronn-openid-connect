import type { ProviderRequest } from '../../http';
import type { IntrospectionRequestInput } from './endpoints/introspection/steps/parse-request';

export async function introspectionRequestOf(request: ProviderRequest): Promise<IntrospectionRequestInput> {
  return {
    contentType: request.headers['content-type'] ?? null,
    authorization: request.headers.authorization ?? null,
    body: await request.readBody().catch(() => null),
  };
}
