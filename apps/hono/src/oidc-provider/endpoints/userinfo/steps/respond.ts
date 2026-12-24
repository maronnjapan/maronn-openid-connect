import type { UserInfoEndpointResponse } from '../response.js';
import { step } from '../../step.js';
import type { EndpointResponse } from '../../response.js';

export const meta = step({
  id: 'respond',
  endpoint: 'userinfo',
  kind: 'respond',
  label: '応答する（no-store）',
  spec: 'RFC 6750 §5.2',
  function: 'respondUserInfo',
  consumes: ['userInfoResponse'],
  produces: [],
  removable: false,
});

export function respondUserInfo(response: UserInfoEndpointResponse): EndpointResponse {
  const headers = { 'Cache-Control': 'no-store', Pragma: 'no-cache', ...response.headers };
  if (response.text !== undefined) {
    return { status: response.status, text: response.text, headers };
  }
  return { status: response.status, body: response.body ?? {}, headers };
}
