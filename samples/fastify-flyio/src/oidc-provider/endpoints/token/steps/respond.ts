import type { EndpointResponse } from '../../response.js';
import type { TokenEndpointResponse } from '../response.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'respond',
  endpoint: 'token',
  kind: 'respond',
  label: '応答する（no-store）',
  spec: 'RFC 6749 §5.1',
  function: 'respondToken',
  consumes: ['tokenResponse'],
  produces: [],
  removable: false,
});

export function respondToken(response: TokenEndpointResponse): EndpointResponse {
  return {
    status: response.status,
    body: response.body,
    headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache', ...response.headers },
  };
}
