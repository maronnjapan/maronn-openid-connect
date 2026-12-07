/**
 * EXPERIMENTAL — the edge of the CIBA authentication device screens (CIBA
 * Core 1.0 §7.1): what their steps read from the request.
 *
 * A mapper takes the Web standard Request and returns the raw values the
 * input of a step names; the step checks them. The same mapper serves Hono
 * (c.req.raw), Express, Fastify and the Route Handlers of Next.js.
 *
 * The forms are not read here: the handler reads the body (page.tsx with the
 * body parser of its router, a Route Handler of Next.js with
 * readFormFields()), and passes its fields as the CibaLoginSubmission (POST
 * /ciba/login) or the CibaDecisionSubmission (POST /ciba/approve) of
 * outcome.ts.
 */
import type { CibaCookieInput } from './outcome.js';

/**
 * リクエストから、OP のセッションの Cookie とログイントランザクションのバインディング Cookie を運ぶ `Cookie` ヘッダーを取り出して返す。
 *
 * ヘッダーがなければ `null` を返す。
 * ボディは読まない。
 */
export function cibaCookiesOf(request: Request): CibaCookieInput {
  return { cookie: request.headers.get('Cookie') };
}
