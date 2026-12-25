import {
  findPendingRecordByUserCode,
  recordDeviceLoginFailure,
  validateVerificationBinding,
  validateVerificationCsrfToken,
} from '@maronn-openid-connect/experimental/device-authorization-grant';
import { buildSessionCookie } from '../../../../../cookies.js';
import { parseDeviceBindingSecret } from '../../../cookies.js';
import { deviceAuthorizationConfig } from '../../../config.js';
import { resolveGrantableScopes } from '../../../../../scopes.js';
import { type DeviceOutcome, type DeviceLoginSubmission, verificationFailure } from '../outcome.js';
import {
  completedPasswordLogin,
  offersPasswordLogin,
} from '../../../../../endpoints/login/password-login.js';
import { establishBrowserSession } from '../../../../../endpoints/login/steps/establish-session.js';
import { step } from '../../../../../endpoints/step.js';
import { missingLoginMethodsError, sessionMeetsLoginPolicy } from '../../../../../login-policy.js';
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
  deps: Pick<
    ProviderDependencies,
    'deviceAuthorizationStore' | 'browserSessionStore' | 'userStore' | 'loginMethods' | 'loginPolicy'
  >,
  input: DeviceLoginSubmission,
): Promise<DeviceOutcome> {
  const { userCode: submittedUserCode, csrfToken, username, password } = input;

  const deviceStore = deps.deviceAuthorizationStore;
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
  if (!offersPasswordLogin(deps)) return missingLoginMethodsError();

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

  // [^device-authorization-grant.device.submit-login.5]
  const loginMethods = [completedPasswordLogin()];
  const isEnough = await sessionMeetsLoginPolicy(deps, { subject: user.sub, loginMethods }, record, input.request);
  if (!isEnough) return missingLoginMethodsError();

  const { sessionId } = await establishBrowserSession(deps, user.sub, loginMethods);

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
