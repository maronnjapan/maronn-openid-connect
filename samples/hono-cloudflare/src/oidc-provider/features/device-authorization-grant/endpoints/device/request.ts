/**
 * EXPERIMENTAL — the edge of the device verification screens (RFC 8628
 * §3.3): what their steps read from the request.
 *
 * A mapper takes the Web standard Request and returns the raw values the
 * input of a step names; the step checks them. The same mapper serves Hono
 * (c.req.raw), Express, Fastify and the Route Handlers of Next.js.
 *
 * The forms are not read here: the handler reads the body (page.tsx with the
 * body parser of its router, a Route Handler of Next.js with
 * readFormFields()), and passes its fields as the submitted user_code (POST
 * /device), the DeviceLoginSubmission (POST /device/login) or the
 * DeviceDecisionSubmission (POST /device/approve) of outcome.ts.
 */
import type { DeviceCookieInput } from './outcome.js';

/**
 * リクエストから、OP のセッションの Cookie と `user_code` のバインディング Cookie を運ぶ `Cookie` ヘッダーを取り出して返す。
 *
 * ヘッダーがなければ `null` を返す。
 * ボディは読まない。
 */
export function deviceCookiesOf(request: Request): DeviceCookieInput {
  return { cookie: request.headers.get('Cookie') };
}
