/**
 * Consent step (screen routing layer).
 *
 * consentPage is the consent form (GET /consent) and consentDecisionRoute is
 * what the form posts to (POST /consent/decision). Neither holds OIDC logic:
 * prepareConsent() and submitConsent() (pipeline.ts) find the transaction,
 * check the form, record the End-User's decision, mint the authorization code
 * and build the authorization response for the client (OIDC Core 1.0
 * §3.1.2.5 / §3.1.2.6), and report what happened as an outcome; this file
 * turns the outcome into the form or an answer. Restyle the form here.
 *
 * The file is named pages.tsx, not page.tsx: the editor plugin of Next.js
 * takes every page.* below app/ for a page of the App Router, and reports the
 * exports of this one as errors.
 */
import type { ReactNode } from 'react';
import { ClientSummary, clientDisplayName } from '../../client-summary';
import { buildTransactionPath } from '../../core';
import { respondToClient } from '../../pages/authorization-response';
import { redirectToErrorPage } from '../../pages/error-redirect';
import { pageUrl, redirectFromPage, type PageInput, type PageRedirect, type ProviderPage } from '../../pages/react-page';
import { redirectWithCookies } from '../../pages/respond';
import { toResponse, type EndpointInput, type ProviderResponse, type ProviderRoute } from '../handler';
import { prepareConsent, submitConsent } from './pipeline';
import { consentRequestOf, consentSubmissionOf } from './request';

export const consentPage = { path: '/consent', render: renderConsentPage } satisfies ProviderPage;
export const consentAnswerRoute = { path: '/consent/answer', handlers: { GET: answerConsentPage } } satisfies ProviderRoute;
export const consentDecisionRoute = { path: '/consent/decision', handlers: { POST: submitConsentDecision } } satisfies ProviderRoute;

/**
 * 同意フォームを描画して返し、このブラウザが続けられるトランザクションがなければ `undefined` を返す（`GET /consent`）。
 *
 * フォームは、URL の `transaction_id` がトランザクションの Cookie と一致するときだけ描画する。
 * 送信を受ける処理（`submitConsent()`）は、Cookie、URL、フォームの値がすべて一致することを求めるので、`transaction_id` はフォームの送信先の URL と隠しフィールドに、`csrf_token` は隠しフィールドに残す。
 *
 * 表示するスコープは、このエンドユーザーが実際に許可できるものだけである。
 * クライアントは、`client_name`、ロゴ、ポリシーへのリンクで示し、名前を登録していなければ `client_id` で示す（OIDC Dynamic Client Registration 1.0 §2、client-summary.tsx）。
 *
 * `steps.config.ts` の関数が応答を返したときは、フォームを描画せず、`/consent/answer` へ移す（`answerConsentPage()`）。
 */
async function renderConsentPage({ request, deps }: PageInput): Promise<ReactNode | PageRedirect | undefined> {
  const screen = await prepareConsent(deps, consentRequestOf(request));
  if (screen.kind === 'error') return undefined;
  if (screen.kind === 'response') return redirectFromPage(deps.config.issuer, '/consent/answer', request);

  return (
    <main>
      <h1>Authorize Application</h1>
      <ClientSummary client={screen.client}>
        Client <strong>{clientDisplayName(screen.client)}</strong> is requesting access to the following
        scopes:
      </ClientSummary>
      <ul>
        {screen.scopes.map((scope) => (
          <li key={scope}>{scope}</li>
        ))}
      </ul>
      {/*
        The submit buttons carry the authorization decision (OIDC Core 1.0
        §3.1.2.4). The validate-decision step accepts exactly 'approve' and
        'deny' and rejects everything else, so keep both values when
        customizing this markup: renaming 'approve' makes every approval fail
        with an error page.
      */}
      <form method="post" action={buildTransactionPath('/consent/decision', screen.transactionId)}>
        <input type="hidden" name="transaction_id" value={screen.transactionId} />
        <input type="hidden" name="csrf_token" value={screen.csrfToken} />
        <button type="submit" name="action" value="approve">
          Approve
        </button>
        <button type="submit" name="action" value="deny">
          Deny
        </button>
      </form>
    </main>
  );
}

/**
 * `steps.config.ts` の関数が同意画面の代わりに返した応答を、そのまま送る（`GET /consent/answer`）。
 *
 * Next.js のページは、ステータスもヘッダーも本文も決められないので、`renderConsentPage()` はこのルートへ移す。
 * ここで同じステップと関数をもう一度動かし、応答を得る。
 * 関数が今度は応答を返さなければ、同意画面へ戻す。
 */
async function answerConsentPage({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  const screen = await prepareConsent(deps, consentRequestOf(request));
  if (screen.kind === 'response') return toResponse(screen.response);
  return redirectWithCookies(pageUrl(deps.config.issuer, '/consent', request), [], 303);
}

/**
 * 同意の決定を処理し、認可レスポンスで応答する（`POST /consent/decision`）。
 *
 * 承認でも拒否でも、認可レスポンスを認可リクエストのレスポンスモードで返し（302 のリダイレクトか、`form_post` のフォーム）、結果に入っている Cookie（トランザクションの Cookie を消すもの）を付ける。
 *
 * フォームが別オリジンから送られたとき、トランザクションが見つからないか期限切れのとき、`csrf_token` が一致しないとき、決定の値が `approve` でも `deny` でもないときは、ブラウザを OP のエラー画面へ 303 でリダイレクトする。
 * ログインのステップが保存したサブジェクトがないまま承認されたときは、`/login` へ 303 でリダイレクトする。
 * URL はどれも、リクエストの URL ではなく設定の `issuer` から作る（OIDC Discovery 1.0 §3、RFC 9700 §2.1）。
 */
async function submitConsentDecision({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  const issuer = deps.config.issuer;
  const submission = await consentSubmissionOf(request);
  const outcome = await submitConsent(deps, submission);

  if (outcome.kind === 'error') return redirectToErrorPage(issuer, outcome.error, outcome.errorDescription);
  if (outcome.kind === 'response') return toResponse(outcome.response);
  if (outcome.kind === 'invalid_decision') {
    // OIDC Core 1.0 Section 3.1.2.4 / 3.1.2.6: no decision was obtained, which
    // is not the same as the End-User denying — so the browser stays on the OP's
    // own error page instead of being sent back to the client. 'approve' and
    // 'deny' are the values the logic accepts; the buttons of the form above
    // must keep sending exactly those.
    return redirectToErrorPage(
      issuer,
      'invalid_request',
      'Invalid consent decision. Please use the Approve or Deny button.',
    );
  }
  if (outcome.kind === 'session_missing') {
    // The login step was skipped or its hand-off expired: sign in again for the
    // same transaction. The form's transaction_id is the one the cookie names
    // (the load-transaction step checked it).
    return redirectWithCookies(
      new URL(buildTransactionPath('/login', submission.transactionId), issuer).toString(),
      [],
      303,
    );
  }
  // Approved or denied: the authorization response, in the response mode the
  // request asked for (a redirect, or the form a form_post response is posted from).
  return respondToClient(outcome.response, outcome.cookies);
}
