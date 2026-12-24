/**
 * The values the client registration endpoint reads from a request, as its
 * steps take them.
 *
 * A mapper only takes the values out of the request: it does not
 * check them, reads no dependency and never throws. The steps check the
 * values (endpoints/register/steps/check-request-headers.ts,
 * endpoints/register/steps/parse-request.ts).
 *
 * The headers and the body have a mapper each, so the handler reads the body
 * only after the step that checks the headers let the request through.
 */
import type { ProviderRequest } from '../../http.js';
import type { RegistrationRequestHeaders } from './endpoints/register/steps/check-request-headers.js';

/**
 * 登録リクエストから、`Authorization`、`Content-Type`、`Content-Length` のヘッダーの値を取り出す。
 *
 * ボディは読まない。
 */
export function registrationRequestHeadersOf(request: ProviderRequest): RegistrationRequestHeaders {
  return {
    authorization: request.headers.authorization ?? null,
    contentType: request.headers['content-type'] ?? null,
    contentLength: request.headers['content-length'] ?? null,
  };
}

/**
 * 登録リクエストのボディの文字列を読んで返す。
 *
 * ボディは一度だけ読む。
 * 読めなかったときは `null` を返す。
 */
export async function registrationRequestBodyOf(request: ProviderRequest): Promise<string | null> {
  return request.readBody().catch(() => null);
}
