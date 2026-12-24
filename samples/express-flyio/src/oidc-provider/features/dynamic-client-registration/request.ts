import type { ProviderRequest } from '../../http.js';
import type { RegistrationRequestHeaders } from './endpoints/register/steps/check-request-headers.js';

export function registrationRequestHeadersOf(request: ProviderRequest): RegistrationRequestHeaders {
  return {
    authorization: request.headers.authorization ?? null,
    contentType: request.headers['content-type'] ?? null,
    contentLength: request.headers['content-length'] ?? null,
  };
}

export async function registrationRequestBodyOf(request: ProviderRequest): Promise<string | null> {
  return request.readBody().catch(() => null);
}
