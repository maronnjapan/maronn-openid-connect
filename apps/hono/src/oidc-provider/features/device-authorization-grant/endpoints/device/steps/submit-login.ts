import {
  findPendingRecordByUserCode,
  recordDeviceLoginFailure,
  validateVerificationBinding,
  validateVerificationCsrfToken,
} from '@maronn-openid-connect/experimental/device-authorization-grant';
import { generateRandomString } from '../../../../../core/index.js';
import { buildSessionCookie } from '../../../../../cookies.js';
import { parseDeviceBindingSecret } from '../../../cookies.js';
import { deviceAuthorizationConfig } from '../../../config.js';
import { resolveGrantableScopes } from '../../../../../scopes.js';
import { type DeviceOutcome, type DeviceLoginSubmission, verificationFailure } from '../outcome.js';
import { step } from '../../../../../endpoints/step.js';
import type { UserStorage } from '../../../../../store.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

export const meta = step({
  id: 'submit-login',
  endpoint: 'device',
  feature: 'device-authorization-grant',
  kind: 'validate',
  label: 'このブラウザでエンドユーザーをログインさせる',
  spec: 'RFC 8628 §3.3',
  function: 'submitDeviceLogin',
  consumes: ['input', 'record', 'bindingCookie'],
  produces: ['session'],
  removable: false,
});

export async function submitDeviceLogin(
  deps: Pick<ProviderDependencies, 'deviceAuthorizationStore' | 'browserSessionStore' | 'userStore'>,
  input: DeviceLoginSubmission,
): Promise<DeviceOutcome> {
  const { userCode: submittedUserCode, csrfToken, username, password } = input;

  const deviceStore = deps.deviceAuthorizationStore;
  const browserSessionStore = deps.browserSessionStore;
  const userStore: UserStorage = deps.userStore;

  const record = await findPendingRecordByUserCode(submittedUserCode, deviceStore);
  if (!record) {
    return { kind: 'invalid_user_code', userCode: submittedUserCode };
  }

  try {
    await validateVerificationBinding(
      record,
      parseDeviceBindingSecret(input.cookie, record.userCode),
    );
    validateVerificationCsrfToken(record, csrfToken);
  } catch (error) {
    return verificationFailure(error);
  }

  // [^device-authorization-grant.device.submit-login.1]
  const user = await userStore.authenticate(username, password);
  if (!user) {
    // [^device-authorization-grant.device.submit-login.2]
    const failure = await recordDeviceLoginFailure(
      record,
      deviceStore,
      deviceAuthorizationConfig.maxLoginAttempts,
    );
    if (!failure.canRetry) {
      // [^device-authorization-grant.device.submit-login.3]
      return { kind: 'locked_out' };
    }
    return {
      kind: 'invalid_credentials',
      userCode: record.userCodeDisplay,
      csrfToken,
      remainingAttempts: failure.remainingAttempts,
    };
  }

  const authTime = Math.floor(Date.now() / 1000);
  const sessionId = generateRandomString(32);
  await browserSessionStore.set(sessionId, { subject: user.sub, authTime });

  // [^device-authorization-grant.device.submit-login.4]
  return {
    kind: 'approval',
    userCode: record.userCodeDisplay,
    csrfToken,
    clientId: record.clientId,
    scopes: await resolveGrantableScopes(record.scope, user.sub),
    cookies: [buildSessionCookie(sessionId)],
  };
}
