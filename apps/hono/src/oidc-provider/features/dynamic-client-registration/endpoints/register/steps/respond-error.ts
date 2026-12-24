import { isClientRegistrationError } from '../../../registration-error.js';
import { RegistrationEndpointError, registrationResponseOf } from '../response.js';
import { step } from '../../../../../endpoints/step.js';
import type { EndpointResponse } from '../../../../../endpoints/response.js';

export const meta = step({
  id: 'respond-error',
  endpoint: 'register',
  feature: 'dynamic-client-registration',
  kind: 'respond',
  label: '登録エラーで応答する',
  spec: 'RFC 7591 §3.2.2',
  function: 'respondRegistrationError',
  consumes: [],
  produces: [],
  removable: false,
});

export function respondRegistrationError(error: unknown): EndpointResponse {
  if (error instanceof RegistrationEndpointError) {
    return registrationResponseOf(error.response);
  }
  if (isClientRegistrationError(error)) {
    return registrationResponseOf({
      status: 400,
      body: { error: error.error, error_description: error.errorDescription },
    });
  }
  return registrationResponseOf({ status: 500, body: { error: 'server_error' } });
}
