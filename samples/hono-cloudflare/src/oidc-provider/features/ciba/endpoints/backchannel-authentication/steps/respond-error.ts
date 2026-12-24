import { TokenError } from '../../../../../core/index.js';
import { BackchannelAuthenticationError } from '../../../errors.js';
import { BackchannelAuthenticationEndpointError, noStore } from '../response.js';
import { step } from '../../../../../endpoints/step.js';
import type { EndpointResponse } from '../../../../../endpoints/response.js';

export const meta = step({
  id: 'respond-error',
  endpoint: 'backchannel-authentication',
  feature: 'ciba',
  kind: 'respond',
  label: 'OAuth のエラーレスポンスで応答する',
  spec: 'CIBA Core 1.0 §13',
  function: 'respondBackchannelAuthenticationError',
  consumes: [],
  produces: [],
  removable: false,
});

export function respondBackchannelAuthenticationError(error: unknown): EndpointResponse {
  if (error instanceof BackchannelAuthenticationEndpointError) {
    return noStore(error.response);
  }
  if (error instanceof BackchannelAuthenticationError) {
    return noStore({ status: error.statusCode, body: { error: error.code, error_description: error.errorDescription } });
  }
  if (error instanceof TokenError) {
    return noStore({
      status: error.statusCode,
      body: { error: error.error, error_description: error.errorDescription },
      headers: error.wwwAuthenticate ? { 'WWW-Authenticate': error.wwwAuthenticate } : undefined,
    });
  }
  return noStore({ status: 500, body: { error: 'server_error' } });
}
