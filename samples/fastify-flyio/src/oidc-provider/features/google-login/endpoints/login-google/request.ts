/**
 * EXTENSION (google-login) — the edge of the Google login callback: what its
 * steps read from the request.
 *
 * A mapper takes the Web standard Request and returns the raw values the
 * input type of a step names; the step checks them. The same mapper serves
 * Hono (c.req.raw), Express, Fastify and the Route Handler of Next.js.
 *
 * The form is not read here: the handler reads the body (page.ts with the body
 * parser of its router, the Route Handler of Next.js with readFormFields()),
 * and passes its fields as the GoogleCallbackSubmission of outcome.ts.
 */
import type { SessionCookieInput } from '../../../../endpoints/login/steps/discard-session-for-fresh-login.js';
import type { GoogleCallbackCookieInput } from './outcome.js';

/**
 * リクエストから、`g_csrf_token` の Cookie を送る `Cookie` ヘッダーを取り出して返す。
 *
 * Cookie の値は、ボディの `g_csrf_token` と照合するダブルサブミット Cookie である。
 * ヘッダーがなければ `null` を返す。
 * ボディは読まない。
 */
export function googleCallbackCookiesOf(request: Request): GoogleCallbackCookieInput {
  return { cookie: request.headers.get('Cookie') };
}

/**
 * リクエストから、OP のセッションの Cookie を送る `Cookie` ヘッダーを取り出して返す。
 *
 * Cookie が指すのは、`prompt=login` などのときに破棄する、ブラウザの今の OP のセッションである。
 * ボディは読まない。
 */
export function sessionCookieOf(request: Request): SessionCookieInput {
  return { cookie: request.headers.get('Cookie') };
}
