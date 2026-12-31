import { issueHybridConsentResponse } from '../../features/hybrid-flow/steps/issue-hybrid-response';
import { issueImplicitConsentResponse } from '../../features/implicit-flow/steps/issue-implicit-response';
import type { ConsentOutcome, ConsentPreparation, ConsentRequestInput, ConsentSubmission } from './screen';
import { buildApprovedConsentRedirect } from './steps/build-authorization-response';
import { denyAuthorizationRequest } from './steps/deny-authorization';
import { describeConsentScreen } from './steps/describe-consent-screen';
import { issueConsentedAuthorizationCode } from './steps/issue-authorization-code';
import { loadTransaction } from './steps/load-transaction';
import { recordConsentDecision } from './steps/record-consent';
import { rejectCrossOriginFormPost } from './steps/reject-cross-origin-post';
import { requireAuthenticatedSubject } from './steps/require-authenticated-subject';
import { validateConsentCsrfToken } from './steps/validate-csrf-token';
import { validateConsentDecision } from './steps/validate-decision';
import type { ProviderDependencies } from '../handler';

export async function prepareConsent(
  deps: ProviderDependencies,
  input: ConsentRequestInput,
): Promise<ConsentPreparation> {
  const loaded = await loadTransaction(deps, input);
  if ('kind' in loaded) return loaded;
  const { transactionId, transaction } = loaded;

  const screen = await describeConsentScreen(deps, transactionId, transaction);

  return screen;
}

export async function submitConsent(deps: ProviderDependencies, input: ConsentSubmission): Promise<ConsentOutcome> {
  const { csrfToken, action } = input;

  // [^consent.pipeline.1]
  const sameOriginError = rejectCrossOriginFormPost(deps, input);
  if (sameOriginError) return sameOriginError;

  const loaded = await loadTransaction(deps, input, [input.transactionId]);
  if ('kind' in loaded) return loaded;
  const { transactionId, transaction } = loaded;

  // [^consent.pipeline.2]
  const csrfError = validateConsentCsrfToken(transaction, csrfToken);
  if (csrfError) return csrfError;

  if (action === 'deny') {
    return denyAuthorizationRequest(deps, transactionId, transaction);
  }

  const decisionError = validateConsentDecision(action);
  if (decisionError) return decisionError;

  const session = await requireAuthenticatedSubject(deps, transactionId, transaction);
  if (!session) {
    return { kind: 'session_missing' };
  }

  const implicitResponse = await issueImplicitConsentResponse(deps, { transactionId, transaction, session });
  if (implicitResponse) return implicitResponse;

  const hybridResponse = await issueHybridConsentResponse(deps, { transactionId, transaction, session });
  if (hybridResponse) return hybridResponse;

  const { responseParams, authCodeData, grantedScope } = await issueConsentedAuthorizationCode(
    deps,
    transactionId,
    transaction,
    session,
  );

  await recordConsentDecision(deps, transactionId, transaction, session, authCodeData, grantedScope);

  return buildApprovedConsentRedirect(deps, transaction, session, responseParams.redirectUri, {
    code: authCodeData.code,
    state: responseParams.state,
  });
}
