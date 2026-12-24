import { noStore } from '../response';
import { step } from '../../../../../endpoints/step';
import type { EndpointResponse } from '../../../../../endpoints/response';

export const meta = step({
  id: 'respond',
  endpoint: 'revocation',
  feature: 'revocation',
  kind: 'respond',
  label: '空のボディの 200 で応答する',
  spec: 'RFC 7009 §2.2',
  function: 'respondRevocation',
  consumes: [],
  produces: [],
  removable: false,
});

export function respondRevocation(): EndpointResponse {
  return noStore({ status: 200 });
}
