import type { TokenClientInfo } from '../../../../../core';
import {
  createDeviceAuthorizationRecord,
  type DeviceAuthorizationRecord,
} from '@maronn-openid-connect/experimental/device-authorization-grant';
import { step } from '../../../../../endpoints/step';
import { deviceAuthorizationConfig } from '../../../config';
import type { ProviderDependencies } from '../../../../../dependencies';

export const meta = step({
  id: 'issue-device-code',
  endpoint: 'device-authorization',
  feature: 'device-authorization-grant',
  kind: 'issue',
  label: 'device_code と user_code を発行する',
  spec: 'RFC 8628 §3.2 / §5.2',
  function: 'issueDeviceCodes',
  consumes: ['client', 'scope'],
  produces: ['record'],
  removable: false,
});

export async function issueDeviceCodes(
  deps: Pick<ProviderDependencies, 'deviceAuthorizationStore'>,
  client: TokenClientInfo,
  scope: string[],
): Promise<DeviceAuthorizationRecord> {
  const deviceStore = deps.deviceAuthorizationStore;
  return createDeviceAuthorizationRecord({
    clientId: client.clientId,
    scope,
    store: deviceStore,
    expiresIn: deviceAuthorizationConfig.deviceCodeExpiresIn,
    interval: deviceAuthorizationConfig.pollInterval,
  });
}
