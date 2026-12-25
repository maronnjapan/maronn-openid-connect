import { issueHybridConsentResponse } from '../../features/hybrid-flow/steps/issue-hybrid-response.js';
import { issueImplicitConsentResponse } from '../../features/implicit-flow/steps/issue-implicit-response.js';
import type { ConsentOutcome, ConsentPreparation, ConsentRequestInput, ConsentSubmission } from './screen.js';
import { buildApprovedConsentRedirect } from './steps/build-authorization-response.js';
import { denyAuthorizationRequest } from './steps/deny-authorization.js';
import { describeConsentScreen } from './steps/describe-consent-screen.js';
import { issueConsentedAuthorizationCode } from './steps/issue-authorization-code.js';
import { loadTransaction } from './steps/load-transaction.js';
import { recordConsentDecision } from './steps/record-consent.js';
import { rejectCrossOriginFormPost } from './steps/reject-cross-origin-post.js';
import { requireAuthenticatedSubject } from './steps/require-authenticated-subject.js';
import { validateConsentCsrfToken } from './steps/validate-csrf-token.js';
import { validateConsentDecision } from './steps/validate-decision.js';
import type { ProviderDependencies } from '../handler.js';

export async function prepareConsent(
  deps: ProviderDependencies,
  input: ConsentRequestInput,
): Promise<ConsentPreparation> {
  // [load-transaction] Cookie が指すトランザクションを読み込む
  const loaded = await loadTransaction(deps, input);
  if ('kind' in loaded) return loaded;
  const { transactionId, transaction } = loaded;

  // [describe-consent-screen] 同意画面の表示内容を組み立てる
  const screen = await describeConsentScreen(deps, transactionId, transaction);

  return screen;
}

export async function submitConsent(deps: ProviderDependencies, input: ConsentSubmission): Promise<ConsentOutcome> {
  const { csrfToken, action } = input;

  // [reject-cross-origin-post] 別オリジンからのフォーム POST を拒否する
  // [^consent.pipeline.1]
  const sameOriginError = rejectCrossOriginFormPost(deps, input);
  if (sameOriginError) return sameOriginError;

  // [load-transaction] Cookie が指すトランザクションを読み込む
  const loaded = await loadTransaction(deps, input, [input.transactionId]);
  if ('kind' in loaded) return loaded;
  const { transactionId, transaction } = loaded;

  // [validate-csrf-token] csrf_token をトランザクションと照合する
  // [^consent.pipeline.2]
  const csrfError = validateConsentCsrfToken(transaction, csrfToken);
  if (csrfError) return csrfError;

  // [^consent.pipeline.3]
  const issuer: string = deps.config.issuer;

  // [deny-authorization] 拒否: access_denied で応答する — OIDC Core 1.0 §3.1.2.6
  if (action === 'deny') {
    return denyAuthorizationRequest(deps, transactionId, transaction, issuer);
  }

  // [validate-decision] 明示的な承認を求める — OIDC Core 1.0 §3.1.2.4
  const decisionError = validateConsentDecision(action);
  if (decisionError) return decisionError;

  // [require-authenticated-subject] ログイン済みのサブジェクトを取り出す
  const session = await requireAuthenticatedSubject(deps, transactionId, transaction);
  if (!session) {
    return { kind: 'session_missing' };
  }

  // [issue-implicit-response] (feature: implicit-flow) インプリシットフロー: トークンを直接発行する — OIDC Core 1.0 §3.2.2.5
  const implicitResponse = await issueImplicitConsentResponse(deps, { transactionId, transaction, session, issuer });
  if (implicitResponse) return implicitResponse;

  // [issue-hybrid-response] (feature: hybrid-flow) ハイブリッドフロー: コードとトークンを発行する — OIDC Core 1.0 §3.3.2.5
  const hybridResponse = await issueHybridConsentResponse(deps, { transactionId, transaction, session, issuer });
  if (hybridResponse) return hybridResponse;

  // [issue-authorization-code] 認可コードを発行する — OIDC Core 1.0 §3.1.2.5
  const { responseParams, authCodeData, grantedScope } = await issueConsentedAuthorizationCode(
    deps,
    transactionId,
    transaction,
    session,
  );

  // [record-consent] 同意とグラントを記録する — OIDC Core 1.0 §3.1.2.4
  await recordConsentDecision(deps, transactionId, transaction, session, authCodeData, grantedScope);

  // [build-authorization-response] 認可レスポンスを組み立てる
  return buildApprovedConsentRedirect(deps, transaction, session, responseParams.redirectUri, {
    code: authCodeData.code,
    state: responseParams.state,
  }, issuer);
}
