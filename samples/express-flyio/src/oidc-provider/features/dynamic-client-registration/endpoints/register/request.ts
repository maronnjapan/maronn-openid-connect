/**
 * The edge of the client registration endpoint: what its steps read from the
 * request.
 *
 * A mapper takes the Web standard Request and returns the raw values the
 * input type of a step names; the step checks them. The same mapper serves
 * Hono (c.req.raw), Express, Fastify and the Route Handler of Next.js.
 *
 * Each block reads what its own step needs, where it needs it: the headers
 * are checked before the body is read, so a request the headers refuse is
 * never read into memory (RFC 7591 §3.1, the maxRegistrationBodyBytes
 * setting).
 */
import type { RegistrationHeadersInput } from './steps/check-request-headers.js';
import type { RegistrationBodyInput } from './steps/parse-request.js';
import type { InitialAccessTokenInput } from './steps/verify-initial-access-token.js';

/**
 * 登録リクエストから、初期アクセストークンを送る `Authorization` ヘッダーを取り出して返す。
 *
 * ボディは読まない。
 */
export function initialAccessTokenOf(request: Request): InitialAccessTokenInput {
  return { authorization: request.headers.get('Authorization') };
}

/**
 * 登録リクエストから、`Content-Type` と `Content-Length` のヘッダーを取り出して返す。
 *
 * ボディは読まない。
 */
export function registrationHeadersOf(request: Request): RegistrationHeadersInput {
  return {
    contentType: request.headers.get('Content-Type'),
    contentLength: request.headers.get('Content-Length'),
  };
}

/**
 * 登録リクエストのボディを読んで返す。
 *
 * ボディは、このリクエストで一度だけ読む。
 * 読めなかったときは null を入れ、どう応答するかは `parseRegistrationRequest()` が決める。
 */
export async function registrationBodyOf(request: Request): Promise<RegistrationBodyInput> {
  return { body: await request.text().catch(() => null) };
}
