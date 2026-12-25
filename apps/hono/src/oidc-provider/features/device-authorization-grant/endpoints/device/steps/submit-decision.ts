import {
  approveDeviceAuthorization,
  denyDeviceAuthorization,
  findPendingRecordByUserCode,
  validateVerificationBinding,
} from '@maronn-openid-connect/experimental/device-authorization-grant';
import { buildClearedDeviceBindingCookie, parseDeviceBindingSecret } from '../../../cookies.js';
import { parseSessionId } from '../../../../../cookies.js';
import { resolveGrantableScopes } from '../../../../../scopes.js';
import { type DeviceOutcome, type DeviceDecisionSubmission, verificationFailure } from '../outcome.js';
import { step } from '../../../../../endpoints/step.js';
import { missingLoginMethodsError, sessionMeetsLoginPolicy } from '../../../../../login-policy.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

export const meta = step({
  id: 'submit-decision',
  endpoint: 'device',
  feature: 'device-authorization-grant',
  kind: 'persist',
  label: 'デバイスを承認または拒否する',
  spec: 'RFC 8628 §3.3',
  function: 'submitDeviceDecision',
  calls: ['consentResolver.recordConsent', 'consentResolver.recordGrant'],
  consumes: ['input', 'record', 'bindingCookie', 'session'],
  produces: [],
  removable: false,
});

export async function submitDeviceDecision(
  deps: Pick<
    ProviderDependencies,
    'deviceAuthorizationStore' | 'browserSessionStore' | 'consentResolver' | 'loginMethods' | 'loginPolicy'
  >,
  input: DeviceDecisionSubmission,
): Promise<DeviceOutcome> {
  const { userCode: submittedUserCode, csrfToken, decision } = input;

  const deviceStore = deps.deviceAuthorizationStore;
  const browserSessionStore = deps.browserSessionStore;
  const consentResolver = deps.consentResolver;

  const record = await findPendingRecordByUserCode(submittedUserCode, deviceStore);
  if (!record) {
    return { kind: 'invalid_user_code', userCode: submittedUserCode };
  }

  const sessionId = parseSessionId(input.cookie);
  const session = sessionId ? await browserSessionStore.get(sessionId) : undefined;
  if (!session) {
    return { kind: 'session_required' };
  }

  const clearCookie = buildClearedDeviceBindingCookie(record.userCode);
  try {
    await validateVerificationBinding(
      record,
      parseDeviceBindingSecret(input.cookie, record.userCode),
    );

    if (decision === 'approve') {
      // [^device-authorization-grant.device.submit-decision.5]
      if (!(await sessionMeetsLoginPolicy(deps, session, record, input.request))) return missingLoginMethodsError();
      // [^device-authorization-grant.device.submit-decision.1]
      const approved = await approveDeviceAuthorization({
        record,
        store: deviceStore,
        csrfToken,
        subject: session.subject,
        authTime: session.authTime,
      });

      // [^device-authorization-grant.device.submit-decision.2]
      approved.approvedScope = await resolveGrantableScopes(
        approved.approvedScope ?? approved.scope,
        session.subject,
      );
      await deviceStore.update(approved);

      // [^device-authorization-grant.device.submit-decision.3]
      await consentResolver?.recordConsent?.(
        session.subject,
        approved.clientId,
        approved.approvedScope ?? approved.scope,
      );
      // [^device-authorization-grant.device.submit-decision.4]
      if (approved.grantId) {
        await consentResolver?.recordGrant?.(session.subject, approved.clientId, approved.grantId);
      }
      return { kind: 'completed', approved: true, clientId: approved.clientId, cookies: [clearCookie] };
    }

    await denyDeviceAuthorization({ record, store: deviceStore, csrfToken });
    return { kind: 'completed', approved: false, clientId: record.clientId, cookies: [clearCookie] };
  } catch (error) {
    return verificationFailure(error);
  }
}
