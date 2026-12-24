import {
  type DeviceAuthorizationRecord,
  buildDeviceAuthorizationResponse,
} from '@maronn-openid-connect/experimental/device-authorization-grant';
import { noStore } from '../response.js';
import { step } from '../../../../../endpoints/step.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';
import type { EndpointResponse } from '../../../../../endpoints/response.js';

export const meta = step({
  id: 'respond',
  endpoint: 'device-authorization',
  feature: 'device-authorization-grant',
  kind: 'respond',
  label: 'デバイス認可レスポンスで応答する（no-store）',
  spec: 'RFC 8628 §3.2',
  function: 'respondDeviceAuthorization',
  consumes: ['record'],
  produces: [],
  removable: false,
});

export function respondDeviceAuthorization(
  deps: Pick<ProviderDependencies, 'config'>,
  record: DeviceAuthorizationRecord,
): EndpointResponse {
  return noStore({ status: 200, body: buildDeviceAuthorizationResponse(record, deps.config.issuer) });
}
