/**
 * The edge of the authorization endpoint: what its steps read from the
 * request.
 *
 * A mapper takes the Web standard Request and returns the raw values the
 * input type of a step names; the step checks them. The same mapper serves
 * Hono (c.req.raw), Express, Fastify and the Route Handler of Next.js.
 */
import type { ProviderEdge } from '../../edge.js';
import type { SessionRequestInput } from '../../session.js';
import type { AuthorizationHttpRequestInput } from './steps/parse-request.js';

/**
 * 認可リクエストから、HTTP メソッド、URL、`Content-Type` ヘッダー、`POST` のボディを取り出して返す。
 *
 * ボディは `POST` のときだけ、このリクエストで一度だけ読む。
 * 読めなかったときは null を入れ、どう応答するかは `parseAuthorizationRequest()` が決める。
 * `POST` でなければ、パラメータはクエリにあるので、ボディを読まずに null を入れる。
 */
export async function authorizationHttpRequestOf(request: Request): Promise<AuthorizationHttpRequestInput> {
  return {
    method: request.method,
    url: request.url,
    contentType: request.headers.get('Content-Type'),
    body: request.method === 'POST' ? await request.text().catch(() => null) : null,
  };
}

/**
 * リクエストから、ログイン中の OP のセッションを探す値を取り出して返す。
 *
 * `Cookie` ヘッダーのほかは、アプリが渡した関数（`edge.customSessionRequestInputOf`）で取り出す。
 * `cookie` はその関数の値の後に入れるので、関数が `cookie` を返しても上書きされない。
 * ボディは読まない。
 */
export function sessionRequestInputOf(request: Request, edge: ProviderEdge): SessionRequestInput {
  return { ...edge.customSessionRequestInputOf(request), cookie: request.headers.get('Cookie') };
}
