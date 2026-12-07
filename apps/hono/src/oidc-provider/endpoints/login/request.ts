/**
 * The edge of the login endpoint: what its steps read from the request.
 *
 * A mapper takes the Web standard Request and returns the raw values the
 * input type of a step names; the step checks them. The same mapper serves
 * Hono (c.req.raw), Express, Fastify and the Route Handler of Next.js
 * (app/login/submit/route.ts). The login page of Next.js has no Request:
 * transactionReferenceOfPage() of app/login/request.ts takes the values of
 * transactionReferenceOf() out of the page's request headers and query.
 *
 * The fields of the form are not read here: the handler reads the body
 * (page.tsx with the body parser of its router, the Route Handler of Next.js
 * with readFormFields() of http.ts and loginSubmissionOf() of
 * app/login/request.ts) and passes them as the LoginSubmission of screen.ts.
 */
import type { SessionCookieInput } from './steps/discard-session-for-fresh-login.js';
import type { TransactionReferenceInput } from './steps/load-transaction.js';
import type { FormPostOriginInput } from './steps/reject-cross-origin-post.js';

/**
 * リクエストから、トランザクションを指す `Cookie` ヘッダーと、URL の `transaction_id` を取り出して返す。
 *
 * URL の `transaction_id` は、クエリにある順にすべて返す。
 * ボディは読まない。
 */
export function transactionReferenceOf(request: Request): TransactionReferenceInput {
  return {
    cookie: request.headers.get('Cookie'),
    urlTransactionIds: new URL(request.url).searchParams.getAll('transaction_id'),
  };
}

/**
 * フォームの POST から、送信元を示す `Origin` と `Sec-Fetch-Site` のヘッダーを取り出して返す。
 *
 * ボディは読まない。
 */
export function formPostOriginOf(request: Request): FormPostOriginInput {
  return {
    origin: request.headers.get('Origin'),
    secFetchSite: request.headers.get('Sec-Fetch-Site'),
  };
}

/**
 * リクエストから、OP のセッションの Cookie を送る `Cookie` ヘッダーを取り出して返す。
 *
 * ボディは読まない。
 */
export function sessionCookieOf(request: Request): SessionCookieInput {
  return { cookie: request.headers.get('Cookie') };
}
