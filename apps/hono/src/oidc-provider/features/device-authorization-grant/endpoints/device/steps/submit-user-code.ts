import { findPendingRecordByUserCode, issueVerificationBinding } from '@maronn-openid-connect/experimental/device-authorization-grant';
import { buildDeviceBindingCookie } from '../../../cookies.js';
import { parseSessionId } from '../../../../../cookies.js';
import { resolveGrantableScopes } from '../../../../../scopes.js';
import { type DeviceOutcome, type DeviceUserCodeSubmission, remainingTtlSeconds } from '../outcome.js';
import { offersPasswordLogin } from '../../../../../endpoints/login/password-login.js';
import { step } from '../../../../../endpoints/step.js';
import { missingLoginMethodsError, sessionMeetsLoginPolicy } from '../../../../../login-policy.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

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
  deps: Pick<
    ProviderDependencies,
    'deviceAuthorizationStore' | 'browserSessionStore' | 'loginMethods' | 'loginPolicy'
  >,
  input: DeviceUserCodeSubmission,
): Promise<DeviceOutcome> {
  const { userCode: submittedUserCode } = input;

  const deviceStore = deps.deviceAuthorizationStore;
  const browserSessionStore = deps.browserSessionStore;

  const record = await findPendingRecordByUserCode(submittedUserCode, deviceStore);
  if (!record) {
    return { kind: 'invalid_user_code', userCode: submittedUserCode };
  }

  // [^device-authorization-grant.device.submit-user-code.1]
  const { bindingSecret, csrfToken } = await issueVerificationBinding(record, deviceStore);
  const cookie = buildDeviceBindingCookie(
    record.userCode,
    bindingSecret,
    remainingTtlSeconds(record),
  );

  const sessionId = parseSessionId(input.cookie);
  const session = sessionId ? await browserSessionStore.get(sessionId) : undefined;
  if (session) {
    // [^device-authorization-grant.device.submit-user-code.2]
    if (!(await sessionMeetsLoginPolicy(deps, session, record, input.request))) return missingLoginMethodsError();
    return {
      kind: 'approval',
      userCode: record.userCodeDisplay,
      csrfToken,
      clientId: record.clientId,
      scopes: await resolveGrantableScopes(record.scope, session.subject),
      cookies: [cookie],
    };
  }

  // [^device-authorization-grant.device.submit-user-code.3]
  if (!offersPasswordLogin(deps)) return missingLoginMethodsError();
  return {
    kind: 'login',
    userCode: record.userCodeDisplay,
    csrfToken,
    cookies: [cookie],
  };
}
