/**
 * The edge of the endpoints: the only functions a pipeline calls with the
 * request context of its router.
 *
 * A handler of a pipeline takes the dependencies setRequestContext() of app.ts
 * assembled for the request (dependenciesOf()), passes them, the Web standard
 * Request (c.req.raw) and the ResponseHeaders to the function that holds its
 * blocks, and turns the EndpointResponse that function returns into the
 * response of the router (sendResponse()). The function with the blocks never
 * sees the context, so Next.js calls the same steps, and a test calls them
 * without a framework. The handler of /authorize also passes the functions of
 * the app that take the Request (edgeOf(), ProviderEdge of edge.ts).
 *
 * The context is typed by its shape (RouterContext), not as the Context of
 * Hono: the Express and Fastify code the CLI generates passes the WebContext
 * of web/web-router.ts to the same functions, unchanged.
 */
import type { ProviderDependencies } from '../dependencies.js';
import type { ProviderEdge } from '../edge.js';
import type { EndpointResponse, ResponseHeaders } from './response.js';

export type { ProviderDependencies } from '../dependencies.js';
export type { ProviderEdge } from '../edge.js';
export type { EndpointResponse, ResponseHeaders } from './response.js';

/** What the edge reads from and writes to the request context of a router (Hono's Context, the WebContext). */
export interface RouterContext {
  get(key: string): unknown;
  header(name: string, value: string): void;
  json(object: object, status: number): Response;
  body(data: string | null, status: number): Response;
}

/**
 * リクエストの依存を返す。
 *
 * `setRequestContext()`（app.ts）が組み立てて `c.set('provider', …)` で入れたものである。
 *
 * @throws {Error} 依存が入っていないとき（`setRequestContext()` を通らずにハンドラーを呼んだとき）。
 */
export function dependenciesOf(c: Pick<RouterContext, 'get'>): ProviderDependencies {
  const deps = c.get('provider');
  if (deps === undefined) {
    throw new Error('The provider dependencies are not set: run setRequestContext() of app.ts before the endpoint');
  }
  return deps as ProviderDependencies;
}

/**
 * 縁だけが使う値（`Request` を受け取る利用者の関数）を返す。
 *
 * `setRequestContext()`（app.ts）が依存とは別に `c.set('providerEdge', …)` で入れたものである。
 *
 * @throws {Error} 値が入っていないとき（`setRequestContext()` を通らずにハンドラーを呼んだとき）。
 */
export function edgeOf(c: Pick<RouterContext, 'get'>): ProviderEdge {
  const edge = c.get('providerEdge');
  if (edge === undefined) {
    throw new Error('The provider edge is not set: run setRequestContext() of app.ts before the endpoint');
  }
  return edge as ProviderEdge;
}

/**
 * ステップが返した応答の記述を、ルーターのレスポンスにして返す。
 *
 * 記述のヘッダーを付けてから、ハンドラーが持つ `responseHeaders` を付ける。
 * 同じ名前のヘッダーは、大文字と小文字の違いを問わず `responseHeaders` の値になる。
 * 本文は、`text` があればそのまま、`body` があれば JSON にし、どちらもなければ本文なしにする。
 * ヘッダーは `c.header()` で付け、レスポンスは `c.json()` / `c.body()` で作る。
 * CORS のミドルウェア（cors.ts）が `next()` の前に `c.header()` で付けたヘッダーを、レスポンスに残すためである。
 */
export function sendResponse(
  c: RouterContext,
  response: EndpointResponse,
  responseHeaders: ResponseHeaders = {},
): Response {
  for (const [name, value] of Object.entries(response.headers ?? {})) {
    c.header(name, value);
  }
  for (const [name, value] of Object.entries(responseHeaders)) {
    c.header(name, value);
  }
  if (response.text !== undefined) return c.body(response.text, response.status);
  if (response.body !== undefined) return c.json(response.body, response.status);
  return c.body(null, response.status);
}
