/**
 * Consent decision: the Route Handler the consent form of consent/page.tsx
 * posts to. It holds no OIDC logic: submitConsent() (../pipeline.ts) checks
 * the form, records the End-User's decision, mints the authorization code and
 * builds the authorization response for the client (OIDC Core 1.0 §3.1.2.5 /
 * §3.1.2.6), and reports what happened as an outcome; this file turns the
 * outcome into HTTP.
 *
 * A Route Handler, not a Server Action: the authorization response is a
 * redirect in the query and fragment response modes, but an HTML page in the
 * Form Post Response Mode (OAuth 2.0 Form Post Response Mode §2), and a
 * Server Action can only redirect.
 */
import { buildTransactionPath } from '@maronn-openid-connect/core';
import { consentSubmissionOf } from '../../_oidc-provider/endpoints/consent/request';
import { redirectToErrorPage, signingKeysUnavailable } from '../../_oidc-provider/http';
import { respondToClient } from '../../_oidc-provider/pages/authorization-response';
import { redirectWithCookies } from '../../_oidc-provider/pages/respond';
import { dependencies } from '../../_oidc-provider/provider';
import { submitConsent } from '../pipeline';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * 同意の決定を処理し、認可レスポンスで応答する。
 *
 * `POST /consent/decision` のルートハンドラである。
 * 承認でも拒否でも、認可レスポンスを認可リクエストのレスポンスモードで返し（302 のリダイレクトか、`form_post` のフォーム）、結果に入っている Cookie（トランザクションの Cookie を消すもの）を付ける。
 *
 * フォームが別オリジンから送られたとき、トランザクションが見つからないか期限切れのとき、`csrf_token` が一致しないとき、決定の値が `approve` でも `deny` でもないときは、ブラウザを OP のエラー画面へ 303 でリダイレクトする。
 * ログインのステップが保存したサブジェクトがないまま承認されたときは、`/login` へ 303 でリダイレクトする。
 * URL はどれも、リクエストの URL ではなく設定の `issuer` から作る（OIDC Discovery 1.0 §3、RFC 9700 §2.1）。
 *
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return signingKeysUnavailable();
  const issuer = deps.config.issuer;

  const submission = await consentSubmissionOf(request);
  const outcome = await submitConsent(deps, submission);

  if (outcome.kind === 'error') return redirectToErrorPage(issuer, outcome.error, outcome.errorDescription);
  if (outcome.kind === 'invalid_decision') {
    // OIDC Core 1.0 Section 3.1.2.4 / 3.1.2.6: no decision was obtained, which
    // is not the same as the End-User denying — so the browser stays on the OP's
    // own error page instead of being sent back to the client. 'approve' and
    // 'deny' are the values the logic accepts; the buttons of consent/page.tsx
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
