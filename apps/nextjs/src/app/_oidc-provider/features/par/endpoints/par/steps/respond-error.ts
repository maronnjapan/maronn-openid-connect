import { ParError } from '../../../par-request';
import { ParEndpointError } from '../response';
import { respondPar } from './respond';
import { step } from '../../../../../endpoints/step';
import type { EndpointResponse } from '../../../../../endpoints/response';

export const meta = step({
  id: 'respond-error',
  endpoint: 'par',
  feature: 'par',
  kind: 'respond',
  label: 'OAuth のエラーレスポンスで応答する',
  spec: 'RFC 9126 §2.3',
  function: 'respondParError',
  consumes: [],
  produces: [],
  removable: false,
});

export function respondParError(error: unknown): EndpointResponse {
  if (error instanceof ParEndpointError) {
    return respondPar(error.response);
  }
  if (error instanceof ParError) {
    return respondPar({
      status: error.statusCode,
      body: { error: error.code, error_description: error.errorDescription },
      headers: error.wwwAuthenticate ? { 'WWW-Authenticate': error.wwwAuthenticate } : undefined,
    });
  }
  return respondPar({ status: 500, body: { error: 'server_error' } });
}
