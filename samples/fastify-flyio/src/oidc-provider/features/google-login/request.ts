import type { ProviderEdge } from '../../edge.js';
import { formOf, sessionRequestInputOf, type ProviderRequest } from '../../http.js';
import type { GoogleLoginCallbackInput } from './endpoints/login-google/outcome.js';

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
