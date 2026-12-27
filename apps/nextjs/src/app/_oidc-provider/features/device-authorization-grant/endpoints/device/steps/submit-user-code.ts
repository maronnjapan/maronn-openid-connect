import { findPendingRecordByUserCode, issueVerificationBinding } from '@maronn-openid-connect/experimental/device-authorization-grant';
import { buildDeviceBindingCookie } from '../../../cookies';
import { type DeviceOutcome, type DeviceUserCodeSubmission, remainingTtlSeconds } from '../outcome';
import { rejectCrossOriginFormPost } from '../../../../../endpoints/login/steps/reject-cross-origin-post';
import { step } from '../../../../../endpoints/step';
import type { ProviderDependencies } from '../../../../../dependencies';

export const meta = step({
  id: 'submit-user-code',
  endpoint: 'device',
  feature: 'device-authorization-grant',
  kind: 'resolve',
  label: 'user_code を照合し、このブラウザを結び付ける',
  spec: 'RFC 8628 §3.3',
  function: 'submitDeviceUserCode',
  consumes: ['input'],
  produces: ['record', 'bindingCookie'],
  removable: false,
});

export async function submitDeviceUserCode(
  deps: Pick<ProviderDependencies, 'config' | 'deviceAuthorizationStore'>,
  input: DeviceUserCodeSubmission,
): Promise<DeviceOutcome> {
  // [^device-authorization-grant.device.submit-user-code.2]
  const sameOriginError = rejectCrossOriginFormPost(deps, input);
  if (sameOriginError) return sameOriginError;

  const deviceStore = deps.deviceAuthorizationStore;
  const record = await findPendingRecordByUserCode(input.userCode, deviceStore);
  if (!record) {
    return { kind: 'invalid_user_code', userCode: input.userCode };
  }

  // [^device-authorization-grant.device.submit-user-code.1]
  const { bindingSecret } = await issueVerificationBinding(record, deviceStore);
  return {
    kind: 'code_accepted',
    userCode: record.userCodeDisplay,
    cookies: [buildDeviceBindingCookie(record.userCode, bindingSecret, remainingTtlSeconds(record))],
  };
}
