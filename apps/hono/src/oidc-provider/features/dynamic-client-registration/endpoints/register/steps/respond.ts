import {
  type DynamicallyRegisteredClient,
  buildClientRegistrationResponse,
} from '../../../registered-client.js';
import { registrationResponseOf } from '../response.js';
import { step } from '../../../../../endpoints/step.js';
import type { EndpointResponse } from '../../../../../endpoints/response.js';

export const meta = step({
  id: 'respond',
  endpoint: 'register',
  feature: 'dynamic-client-registration',
  kind: 'respond',
  label: '201 と登録レスポンスで応答する',
  spec: 'RFC 7591 §3.2.1',
  function: 'respondRegistration',
  consumes: ['client', 'dpopClient', 'mtlsClient', 'postLogoutClient', 'backchannelLogoutClient', 'frontchannelLogoutClient'],
  optional: ['dpopClient', 'mtlsClient', 'postLogoutClient', 'backchannelLogoutClient', 'frontchannelLogoutClient'],
  produces: [],
  removable: false,
});

export function respondRegistration(client: DynamicallyRegisteredClient): EndpointResponse {
  return registrationResponseOf({ status: 201, body: buildClientRegistrationResponse(client) });
}
