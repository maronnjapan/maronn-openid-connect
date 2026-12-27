import type { ProviderEdge } from '../../edge';
import { formOf, sessionRequestInputOf, type ProviderRequest } from '../../http';
import type { GoogleLoginCallbackInput } from './endpoints/login-google/outcome';

export async function googleLoginCallbackOf(
  request: ProviderRequest,
  edge: ProviderEdge,
): Promise<GoogleLoginCallbackInput> {
  const form = await formOf(request);
  return {
    cookie: request.headers.cookie ?? null,
    params: Object.fromEntries(form),
    request: sessionRequestInputOf(request, edge),
  };
}
