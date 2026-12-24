import { TokenError } from '../../../../../core/index.js';
import { DeviceAuthorizationError } from '@maronn-openid-connect/experimental/device-authorization-grant';
import { DeviceAuthorizationEndpointError, noStore } from '../response.js';
import { step } from '../../../../../endpoints/step.js';
import type { EndpointResponse } from '../../../../../endpoints/response.js';

export const meta = step({
  id: 'respond-error',
  endpoint: 'device-authorization',
  feature: 'device-authorization-grant',
  kind: 'respond',
  label: 'OAuth のエラーレスポンスで応答する',
  spec: 'RFC 6749 §5.2',
  function: 'respondDeviceAuthorizationError',
  consumes: [],
  produces: [],
  removable: false,
});

export function respondDeviceAuthorizationError(error: unknown): EndpointResponse {
  if (error instanceof DeviceAuthorizationEndpointError) {
    return noStore(error.response);
  }
  if (error instanceof DeviceAuthorizationError) {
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
