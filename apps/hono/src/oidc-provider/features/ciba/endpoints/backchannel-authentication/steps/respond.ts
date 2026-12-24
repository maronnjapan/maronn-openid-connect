import { noStore } from '../response.js';
import { step } from '../../../../../endpoints/step.js';
import type { EndpointResponse } from '../../../../../endpoints/response.js';

export const meta = step({
  id: 'respond',
  endpoint: 'backchannel-authentication',
  feature: 'ciba',
  kind: 'respond',
  label: 'auth_req_id で応答する（no-store）',
  spec: 'CIBA Core 1.0 §7.3',
  function: 'respondBackchannelAuthentication',
  consumes: ['cibaResponse'],
  produces: [],
  removable: false,
});

export function respondBackchannelAuthentication(response: object): EndpointResponse {
  return noStore({ status: 200, body: response });
}
