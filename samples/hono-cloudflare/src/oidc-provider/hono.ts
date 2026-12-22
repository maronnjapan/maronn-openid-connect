/**
 * The provider on Hono: the one file of the provider that knows the framework.
 *
 * It registers the paths of the provider, turns the request of Hono into the
 * values the provider takes (toProviderRequest()), and turns the Response of
 * the provider into the answer of Hono (toHonoResponse()). Everything between
 * the two mappers (CORS, the HTTP methods of a path, the endpoints, the
 * screens) is the provider's own (app.ts) and runs on any framework.
 *
 * To move to another framework, write this file for it: register the same
 * paths and write the same two mappers.
 */
import type { Context, Hono } from 'hono';
import { createProvider, type OidcProviderAppOptions } from './app.js';
import type { ProviderRequest } from './edge.js';

export type ApplyOidcOptions = OidcProviderAppOptions;

/**
 * 既存の Hono のアプリに OP を組み込む。
 *
 * OP の各パスを、すべての HTTP メソッドを受け付けるルートとして登録する。
 * 受け付けない HTTP メソッドへの 405 とプリフライトへの応答は OP が返すので、ここではメソッドを選ばない。
 * 処理の途中で投げられたエラーは、Hono のエラーハンドラー（`app.onError()`）へ伝わる。
 *
 * @example
 * ```ts
 * import { Hono } from 'hono';
 * import { applyOidc } from './oidc-provider/hono.js';
 *
 * const app = new Hono();
 * app.get('/', (c) => c.text('Hello World'));
 * applyOidc(app, { signingKeyProvider: yourProvider });
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function applyOidc(app: Hono<any>, options: ApplyOidcOptions): void {
  const provider = createProvider(options);
  for (const route of provider.routes) {
    app.all(route.path, async (c) => toHonoResponse(c, await provider.handle(route, toProviderRequest(c))));
  }
}

/** Hono のリクエストを、OP が受け取る値に変換して返す。 */
function toProviderRequest(c: Context): ProviderRequest {
  return { request: c.req.raw, env: c.env };
}

/**
 * OP の `Response` を、Hono のレスポンスに変換して返す。
 *
 * アプリのミドルウェアが `c.header()` で先に設定したヘッダーも残す。
 * 同じ名前のヘッダーは、OP の値になる。
 * ボディは読み終えてから渡すので、`@hono/node-server` は `Content-Length` を付けて返す（ストリームのまま渡すと、チャンクに分けて送られる）。
 */
async function toHonoResponse(c: Context, response: Response): Promise<Response> {
  const body = response.body && new Uint8Array(await response.arrayBuffer());
  return c.newResponse(body, response);
}
