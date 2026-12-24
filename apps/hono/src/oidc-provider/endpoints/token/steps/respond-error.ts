import { TokenError } from '../../../core/index.js';
import type { EndpointResponse } from '../../response.js';
import { TokenEndpointError } from '../response.js';
import { respondToken } from './respond.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'respond-error',
  endpoint: 'token',
  kind: 'respond',
  label: 'OAuth のエラーレスポンスで応答する',
  spec: 'RFC 6749 §5.2 / RFC 6750 §3',
  function: 'respondTokenError',
  consumes: [],
  produces: [],
  removable: false,
});

export function respondTokenError(error: unknown): EndpointResponse {
  // [^token.respond-error.1]
  if (error instanceof TokenEndpointError) {
    return respondToken(error.response);
  }
  if (error instanceof TokenError) {
    // [^token.respond-error.2]
    return respondToken({
      status: error.statusCode,
      body: { error: error.error, error_description: error.errorDescription },
      headers: error.wwwAuthenticate ? { 'WWW-Authenticate': error.wwwAuthenticate } : undefined,
    });
  }
  // [^token.respond-error.3]
  return respondToken({ status: 500, body: { error: 'server_error' } });
}
