import { approveCibaRequest, denyCibaRequest } from '../../../verification.js';
import { generateRandomString } from '../../../../../core/index.js';
import { parseSessionId } from '../../../../../cookies.js';
import { resolveGrantableScopes } from '../../../../../scopes.js';
import { type CibaOutcome, type CibaDecisionSubmission, verificationFailure } from '../outcome.js';
import { step } from '../../../../../endpoints/step.js';
import { missingLoginMethodsError, sessionMeetsLoginPolicy } from '../../../../../login-policy.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

export const meta = step({
  id: 'submit-decision',
  endpoint: 'ciba',
  feature: 'ciba',
  kind: 'persist',
  label: '保留中のリクエストを承認または拒否する',
  spec: 'CIBA Core 1.0 §7.1 (authentication device)',
  function: 'submitCibaDecision',
  calls: ['consentResolver.recordConsent', 'consentResolver.recordGrant'],
  consumes: ['input', 'session'],
  produces: [],
  removable: false,
});

export async function submitCibaDecision(
  deps: Pick<
    ProviderDependencies,
    'browserSessionStore' | 'cibaAuthenticationRequestStore' | 'consentResolver' | 'loginMethods' | 'loginPolicy'
  >,
  input: CibaDecisionSubmission,
): Promise<CibaOutcome> {
  const { authReqId, csrfToken, decision } = input;

  const browserSessionStore = deps.browserSessionStore;
  const cibaStore = deps.cibaAuthenticationRequestStore;
  const consentResolver = deps.consentResolver;

  const sessionId = parseSessionId(input.cookie);
  const session = sessionId ? await browserSessionStore.get(sessionId) : undefined;
  if (!session) {
    return { kind: 'session_required' };
  }

  if (decision !== 'approve' && decision !== 'deny') {
    return { kind: 'invalid_decision' };
  }

  try {
    if (decision === 'approve') {
      // [^ciba.ciba.submit-decision.5]
      const requested = await cibaStore.findByAuthReqId(authReqId);
      if (
        requested?.subject === session.subject &&
        !(await sessionMeetsLoginPolicy(deps, session, requested, input.request))
      ) {
        return missingLoginMethodsError();
      }

      // [^ciba.ciba.submit-decision.1]
      const grantId = generateRandomString(32);
      const approved = await approveCibaRequest({
        authReqId,
        subject: session.subject,
        csrfToken,
        authTime: session.authTime,
        grantId,
        store: cibaStore,
      });
      // [^ciba.ciba.submit-decision.2]
      approved.approvedScope = await resolveGrantableScopes(
        approved.approvedScope ?? approved.scope,
        session.subject,
      );
      await cibaStore.update(approved);

      // [^ciba.ciba.submit-decision.3]
      await consentResolver?.recordConsent?.(
        approved.subject,
        approved.clientId,
        approved.approvedScope ?? approved.scope,
      );
      // [^ciba.ciba.submit-decision.4]
      await consentResolver?.recordGrant?.(approved.subject, approved.clientId, grantId);
      return { kind: 'completed', approved: true, clientId: approved.clientId };
    }

    const record = await cibaStore.findByAuthReqId(authReqId);
    await denyCibaRequest({
      authReqId,
      subject: session.subject,
      csrfToken,
      store: cibaStore,
    });
    return { kind: 'completed', approved: false, clientId: record?.clientId ?? '' };
  } catch (error) {
    return verificationFailure(error);
  }
}
