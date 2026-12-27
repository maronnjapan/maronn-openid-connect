import { approveCibaRequest, denyCibaRequest } from '../../../verification.js';
import { generateRandomString } from '../../../../../core/index.js';
import { resolveGrantableScopes } from '../../../../../scopes.js';
import { requireScreenLogin } from '../../../../../screen-login.js';
import { loginAmrOf } from '../../../../../session.js';
import {
  type CibaDecisionSubmission,
  type CibaOutcome,
  cibaApprovalLoginOf,
  cibaScreenLoginOf,
  verificationFailure,
} from '../outcome.js';
import { step } from '../../../../../endpoints/step.js';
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
    | 'config'
    | 'browserSessionStore'
    | 'transactionStore'
    | 'cibaAuthenticationRequestStore'
    | 'consentResolver'
    | 'loginMethods'
    | 'loginPolicy'
  >,
  input: CibaDecisionSubmission,
): Promise<CibaOutcome> {
  const { authReqId, csrfToken, decision } = input;

  const cibaStore = deps.cibaAuthenticationRequestStore;
  const consentResolver = deps.consentResolver;

  if (decision !== 'approve' && decision !== 'deny') {
    return { kind: 'invalid_decision' };
  }

  const login = await requireScreenLogin(deps, input.request, cibaScreenLoginOf(deps.config.issuer));
  if (login.kind === 'login') return login;
  const { session } = login;

  try {
    const requested = await cibaStore.findByAuthReqId(authReqId);
    if (decision === 'approve') {
      // [^ciba.ciba.submit-decision.5]
      if (requested?.subject === session.subject) {
        const approval = await requireScreenLogin(deps, input.request, cibaApprovalLoginOf(requested));
        if (approval.kind === 'login') return approval;
      }

      // [^ciba.ciba.submit-decision.1]
      const grantId = generateRandomString(32);
      const approved = await approveCibaRequest({
        authReqId,
        subject: session.subject,
        csrfToken,
        authTime: session.authTime,
        amr: loginAmrOf(session),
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

    await denyCibaRequest({
      authReqId,
      subject: session.subject,
      csrfToken,
      store: cibaStore,
    });
    return { kind: 'completed', approved: false, clientId: requested?.clientId ?? '' };
  } catch (error) {
    return verificationFailure(error);
  }
}
