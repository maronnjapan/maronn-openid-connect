import { RevocationError, TokenError } from '../../../../../core/index.js';
import { RevocationEndpointError, noStore } from '../response.js';
import { step } from '../../../../../endpoints/step.js';
import type { EndpointResponse } from '../../../../../endpoints/response.js';

export const meta = step({
  id: 'respond-error',
  endpoint: 'revocation',
  feature: 'revocation',
  kind: 'respond',
  label: 'OAuth のエラーレスポンスで応答する',
  spec: 'RFC 7009 §2.2.1',
  function: 'respondRevocationError',
  consumes: [],
  produces: [],
  removable: false,
});

export function respondRevocationError(error: unknown): EndpointResponse {
  if (error instanceof RevocationEndpointError) {
    return noStore(error.response);
  }
  if (error instanceof TokenError || error instanceof RevocationError) {
    return noStore({
      status: error.statusCode,
      body: { error: error.error, error_description: error.errorDescription },
      headers: error.wwwAuthenticate ? { 'WWW-Authenticate': error.wwwAuthenticate } : undefined,
    });
  }
  return noStore({ status: 500, body: { error: 'server_error' } });
}
