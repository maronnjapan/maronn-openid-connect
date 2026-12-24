import type { ProviderRequest } from '../../http';
import type { UserInfoRequestInput } from './steps/parse-access-token';

export async function userInfoRequestOf(request: ProviderRequest): Promise<UserInfoRequestInput> {
  return {
    method: request.method,
    authorization: request.headers.authorization ?? null,
    contentType: request.headers['content-type'] ?? null,
    body: request.method === 'POST' ? await request.readBody().catch(() => null) : '',
  };
}
