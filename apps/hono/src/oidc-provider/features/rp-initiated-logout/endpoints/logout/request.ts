/**
 * EXPERIMENTAL — the edge of the end_session_endpoint (RP-Initiated Logout
 * 1.0 §2): what its steps read from the request.
 *
 * A mapper takes the Web standard Request and returns the raw values the
 * input of a step names; the step checks them. The same mapper serves Hono
 * (c.req.raw), Express, Fastify and the Route Handlers of Next.js.
 *
 * The form of a POST is not read here: the handler reads the body (page.tsx
 * with the body parser of its router, a Route Handler of Next.js with
 * readFormFields()), and passes its fields as the parameters of the request
 * (POST /logout) or as the csrf_token (POST /logout/approve).
 */
import type { LogoutCookieInput } from './outcome.js';

/**
 * `GET /logout` のリクエストから、URL のクエリのパラメータを返す。
 *
 * パラメータは、`URLSearchParams` のまま、検証せずに返す。
 * ボディは読まない。
 */
export function endSessionParametersOf(request: Request): URLSearchParams {
  return new URL(request.url).searchParams;
}

/**
 * リクエストから、OP のセッションの Cookie とログアウトの確認の Cookie を運ぶ `Cookie` ヘッダーを取り出して返す。
 *
 * ヘッダーがなければ `null` を返す。
 * ボディは読まない。
 */
export function logoutCookiesOf(request: Request): LogoutCookieInput {
  return { cookie: request.headers.get('Cookie') };
}
