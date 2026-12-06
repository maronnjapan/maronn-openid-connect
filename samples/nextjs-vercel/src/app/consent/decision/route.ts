/**
 * The Route Handler of the consent form (POST /consent/decision) of
 * consent/page.tsx. It records the End-User's decision and answers with the
 * authorization response for the client (OIDC Core 1.0 §3.1.2.5 / §3.1.2.6).
 *
 * Each block of submitConsent() calls one step of the consent endpoint
 * (_oidc-provider/endpoints/consent/steps/), the same functions the pipelines
 * of the other frameworks call, in the same order: check where the form was
 * posted from, load the transaction, check the csrf_token, answer a denial
 * with access_denied, require an approval and the subject the login step
 * handed over, issue the authorization code, record the consent and build the
 * authorization response. A request of a response type a feature answers in
 * place of the code alone (the Implicit Flow, the Hybrid Flow) ends in the
 * step of that feature instead of the code.
 *
 * The blocks take the dependencies of the request (deps) and the values the
 * mappers read from the Request (_oidc-provider/endpoints/consent/request.ts)
 * and from the form (../request.ts). The form is read only once its origin is
 * checked. The steps report outcomes, and the blocks turn them into HTTP: an
 * error to the OP's error page, a missing login back to the login screen, and
 * the authorization response to the client (respondToClient() of
 * _oidc-provider/http.ts).
 *
 * A Route Handler, not a Server Action: the authorization response is a
 * redirect in the query and fragment response modes, but an HTML page in the
 * Form Post Response Mode (OAuth 2.0 Form Post Response Mode §2), and a
 * Server Action can only redirect.
 */
import { NextResponse } from 'next/server';
import { buildTransactionPath } from '@maronn-openid-connect/core';
import type { ProviderDependencies } from '../../_oidc-provider/dependencies';
import { formPostOriginOf, transactionReferenceOf } from '../../_oidc-provider/endpoints/consent/request';
import type { ConsentOutcome } from '../../_oidc-provider/endpoints/consent/screen';
import { buildConsentRedirect } from '../../_oidc-provider/endpoints/consent/steps/build-authorization-response';
import { denyAuthorizationRequest } from '../../_oidc-provider/endpoints/consent/steps/deny-authorization';
import { issueConsentedAuthorizationCode } from '../../_oidc-provider/endpoints/consent/steps/issue-authorization-code';
import { loadTransaction } from '../../_oidc-provider/endpoints/consent/steps/load-transaction';
import { recordConsentDecision } from '../../_oidc-provider/endpoints/consent/steps/record-consent';
import { rejectCrossOriginFormPost } from '../../_oidc-provider/endpoints/consent/steps/reject-cross-origin-post';
import { requireAuthenticatedSubject } from '../../_oidc-provider/endpoints/consent/steps/require-authenticated-subject';
import { validateConsentCsrfToken } from '../../_oidc-provider/endpoints/consent/steps/validate-csrf-token';
import { validateConsentDecision } from '../../_oidc-provider/endpoints/consent/steps/validate-decision';
import { issueHybridConsentResponse } from '../../_oidc-provider/features/hybrid-flow/steps/issue-hybrid-response';
import { issueImplicitConsentResponse } from '../../_oidc-provider/features/implicit-flow/steps/issue-implicit-response';
import {
  readFormFields,
  redirectToErrorPage,
  redirectToErrorPageFor,
  respondToClient,
  signingKeysUnavailable,
} from '../../_oidc-provider/http';
import { dependencies } from '../../_oidc-provider/provider';
import { consentSubmissionOf } from '../request';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * 同意フォームの POST に、`submitConsent()` が決めた応答を返す。
 *
 * 署名鍵を読み込めないときは、ほかのエンドポイントと同じく、フォームを確かめる前に 503 の `server_error` で応答する（`signingKeysUnavailable()`）。
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return signingKeysUnavailable();
  return submitConsent(deps, request);
}

/**
 * 同意の決定を処理し、認可レスポンスで応答する。
 *
 * 承認なら認可コードを発行して同意とグラントを記録し、認可コードをクライアントへ返す。
 * トランザクションが束縛の確認（`cnf`。DPoP の `dpop_jkt`、RFC 9449 §10）を持てば、それも認可コードのレコードに入れる。
 * 拒否なら `access_denied` を返す。
 * どちらも認可リクエストのレスポンスモードで返し、トランザクションの Cookie を消す。
 * `implicit-flow` と `hybrid-flow` の機能のレスポンスタイプには、認可コードだけを返す代わりに、その機能のステップが応答する。
 *
 * フォームが別オリジンから送られたとき、トランザクションが見つからないか期限切れのとき、Cookie、URL、フォームの `transaction_id` が同じトランザクションを指さないとき、`csrf_token` が一致しないとき、決定の値が `approve` でも `deny` でもないときは、ブラウザを OP のエラーページへリダイレクトする（303）。
 * ログインのステップが保存したサブジェクトがないまま承認されたときは、`/login` へリダイレクトする（303）。
 *
 * @spec OIDC Core 1.0 §3.1.2.4
 * @spec OIDC Core 1.0 §3.1.2.5
 * @spec OIDC Core 1.0 §3.1.2.6
 * @spec RFC 9449 §10
 */
async function submitConsent(deps: ProviderDependencies, request: Request): Promise<Response> {
  // 決定を処理する前に、送信元、トランザクションの Cookie、`csrf_token` を確かめる。
  // この処理は認可コードを発行するので、承認も拒否も、OP 自身が表示したフォーム以外からは受け付けない。
  // [reject-cross-origin-post] 別オリジンからのフォーム POST を拒否する
  // 最初に、フォームの送信元を、ブラウザ自身が付けるヘッダーで確かめる（cookies.ts の `isSameOriginFormPost()`）。
  // この確認は Cookie にも `csrf_token` にも依存しないので、両方を仕込まれていても偽造された POST を止められる。
  const sameOriginError = rejectCrossOriginFormPost(deps, formPostOriginOf(request));
  if (sameOriginError) return redirectToErrorPageFor(sameOriginError);

  // [load-transaction] Cookie が指すトランザクションを読み込む
  // Cookie、URL、フォームの `transaction_id` が、どれも同じトランザクションを指すときだけ読み込む。
  const input = consentSubmissionOf(await readFormFields(request));
  const loaded = await loadTransaction(deps, transactionReferenceOf(request), [input.transactionId]);
  if ('kind' in loaded) return redirectToErrorPageFor(loaded);
  const { transactionId, transaction } = loaded;

  // [validate-csrf-token] csrf_token をトランザクションと照合する
  // 一致すれば、決定はこのトランザクションのために OP が描画したフォームから送られたと分かる。
  const csrfError = validateConsentCsrfToken(transaction, input.csrfToken);
  if (csrfError) return redirectToErrorPageFor(csrfError);

  // 成功とエラーのどちらの認可レスポンスにも含める発行者の識別子を、設定から読む（RFC 9207 §2）。
  // クライアントは、レスポンスを返した発行者が想定どおりかを確かめられる。
  const issuer = deps.config.issuer;

  // [deny-authorization] 拒否: access_denied で応答する — OIDC Core 1.0 §3.1.2.6
  if (input.action === 'deny') {
    return respondTo(await denyAuthorizationRequest(deps, transactionId, transaction, issuer), transactionId, issuer);
  }

  // [validate-decision] 明示的な承認を求める — OIDC Core 1.0 §3.1.2.4
  const decisionError = validateConsentDecision(input.action);
  if (decisionError) return respondTo(decisionError, transactionId, issuer);

  // [require-authenticated-subject] ログイン済みのサブジェクトを取り出す
  const session = await requireAuthenticatedSubject(deps, transactionId);
  if (!session) return respondTo({ kind: 'session_missing' }, transactionId, issuer);

  // [issue-implicit-response] (feature: implicit-flow) インプリシットフロー: トークンを直接発行する — OIDC Core 1.0 §3.2.2.5
  const implicitResponse = await issueImplicitConsentResponse(deps, { transactionId, transaction, session, issuer });
  if (implicitResponse) return respondTo(implicitResponse, transactionId, issuer);

  // [issue-hybrid-response] (feature: hybrid-flow) ハイブリッドフロー: コードとトークンを発行する — OIDC Core 1.0 §3.3.2.5
  const hybridResponse = await issueHybridConsentResponse(deps, { transactionId, transaction, session, issuer });
  if (hybridResponse) return respondTo(hybridResponse, transactionId, issuer);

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
  const outcome = await buildConsentRedirect(deps, transaction, responseParams.redirectUri, {
    code: authCodeData.code,
    state: responseParams.state,
  }, issuer);
  return respondTo(outcome, transactionId, issuer);
}

/**
 * 同意のステップが決めた結果を、HTTP の応答にして返す。
 *
 * 認可レスポンス（`authorization_response`）なら、認可リクエストが求めたレスポンスモードでクライアントへ応答し、ステップが決めた Cookie（トランザクションの Cookie を消す値）を付ける（http.ts の `respondToClient()`）。
 * エラーなら、OP のエラーページへ 303 でリダイレクトする。
 * 決定の値が `approve` でも `deny` でもないとき（`invalid_decision`）は、`invalid_request` で OP のエラーページへ 303 でリダイレクトする。
 * 決定がないことはエンドユーザーの拒否（`access_denied`、OIDC Core 1.0 §3.1.2.6）とは違うので、クライアントへは返さない。
 * ログインのステップが保存したサブジェクトがないとき（`session_missing`）は、ログインのステップが飛ばされたか期限が切れているので、同じトランザクションのログイン画面へ 303 でリダイレクトする。
 *
 * @spec OIDC Core 1.0 §3.1.2.4
 */
function respondTo(outcome: ConsentOutcome, transactionId: string, issuer: string): Response {
  if (outcome.kind === 'error') return redirectToErrorPageFor(outcome);
  if (outcome.kind === 'invalid_decision') {
    // `approve` と `deny` は、page.tsx のボタンの値と揃えておく必要がある。
    return redirectToErrorPage('invalid_request', 'Invalid consent decision. Please use the Approve or Deny button.');
  }
  if (outcome.kind === 'session_missing') {
    return NextResponse.redirect(new URL(buildTransactionPath('/login', transactionId), issuer), 303);
  }
  return respondToClient(outcome.response, outcome.cookies);
}
