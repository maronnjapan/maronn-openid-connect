import {
  findPendingRecordByUserCode,
  validateVerificationBinding,
} from '@maronn-openid-connect/experimental/device-authorization-grant';
import { parseDeviceBindingSecret } from '../../../cookies.js';
import { resolveGrantableScopes } from '../../../../../scopes.js';
import { requireScreenLogin } from '../../../../../screen-login.js';
import {
  type DeviceApprovalRequest,
  type DeviceOutcome,
  deviceApprovalLoginOf,
  verificationFailure,
} from '../outcome.js';
import { step } from '../../../../../endpoints/step.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

export const meta = step({
  id: 'prepare-approval',
  endpoint: 'device',
  feature: 'device-authorization-grant',
  kind: 'resolve',
  label: 'ログインを求め、承認画面を用意する',
  spec: 'RFC 8628 §3.3',
  function: 'prepareDeviceApproval',
  consumes: ['input', 'record', 'bindingCookie'],
  produces: ['session'],
  removable: false,
});

export async function prepareDeviceApproval(
  deps: Pick<
    ProviderDependencies,
    'config' | 'deviceAuthorizationStore' | 'browserSessionStore' | 'transactionStore' | 'loginMethods' | 'loginPolicy'
  >,
  input: DeviceApprovalRequest,
): Promise<DeviceOutcome> {
  const record = await findPendingRecordByUserCode(input.userCode, deps.deviceAuthorizationStore);
  if (!record) {
    return { kind: 'invalid_user_code', userCode: input.userCode };
  }
  try {
    await validateVerificationBinding(record, parseDeviceBindingSecret(input.cookie, record.userCode));
  } catch (error) {
    return verificationFailure(error);
  }

  const login = await requireScreenLogin(deps, input.request, deviceApprovalLoginOf(record));
  if (login.kind === 'login') return login;
  return {
    kind: 'approval',
    userCode: record.userCodeDisplay,
    csrfToken: record.csrfToken ?? '',
    clientId: record.clientId,
    scopes: await resolveGrantableScopes(record.scope, login.session.subject),
  };
}
