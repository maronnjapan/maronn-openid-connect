/**
 * The provider on Fastify: the one file of the provider that knows the framework.
 *
 * It registers the paths of the provider, turns the request of Fastify into
 * the values the provider takes (toProviderRequest()), and sends the values
 * the provider answers with (sendResponse()). Everything between the two
 * mappers (CORS, the HTTP methods of a path, the endpoints, the screens) is
 * the provider's own (app.ts) and runs on any framework.
 *
 * To move to another framework, write this file for it: register the same
 * paths and write the same two mappers.
 */
import { validateHeaderValue } from 'node:http';
import type { FastifyInstance, FastifyReply, FastifyRequest, HTTPMethods } from 'fastify';
import { createProvider, type OidcProviderAppOptions } from '../oidc-provider/app.js';
import type { ProviderRequest, ProviderResponse } from '../oidc-provider/http.js';

export type ApplyOidcOptions = OidcProviderAppOptions;

/** The methods every provider path is registered for; the provider answers 405 to those it does not serve. */
const METHODS: HTTPMethods[] = ['DELETE', 'GET', 'HEAD', 'OPTIONS', 'PATCH', 'POST', 'PUT'];

/**
 * 既存の Fastify のアプリに OP を組み込む。
 *
 * OP の各パスを、`METHODS` のどの HTTP メソッドでも受け付けるルートとして登録する。
 * 受け付けない HTTP メソッドへの 405 とプリフライトへの応答は OP が返すので、ここではメソッドを選ばない。
 * 処理の途中で投げられたエラーは、Fastify のエラーハンドラー（`setErrorHandler()`）へ伝わる。
 *
 * ルートは専用のプラグインの中に登録し、そのプラグインでは、ボディをバイト列のまま渡すものだけをボディの解析に使う。
 * フォームと JSON のボディは、OP が自分で解析するからである。
 * インスタンスのほかのルートのボディの解析は変わらない。
 *
 * @example
 * ```ts
 * import Fastify from 'fastify';
 * import { applyOidc } from './oidc-provider/fastify.js';
 *
 * const app = Fastify();
 * await applyOidc(app, { signingKeyProvider: yourProvider, config: { issuer: 'https://op.example.com' } });
 * ```
 */
export async function applyOidc(app: FastifyInstance, options: ApplyOidcOptions): Promise<void> {
  const provider = createProvider(options);
  await app.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser('*', { parseAs: 'buffer' }, (_request, body, done) => {
      done(null, body);
    });
    for (const route of provider.routes) {
      scope.route({
        method: METHODS,
        url: route.path,
        exposeHeadRoute: false,
        handler: async (request, reply) =>
          sendResponse(reply, await provider.handle(route, toProviderRequest(request))),
      });
    }
  });
}

/**
 * Fastify のリクエストを、OP が受け取る値に変換して返す。
 *
 * ボディは、`applyOidc()` のプラグインがバイト列のまま受け取ったものである。
 */
function toProviderRequest(request: FastifyRequest): ProviderRequest {
  return {
    method: request.method,
    // クエリだけを使うので、オリジンは何でもよい。
    query: new URL(request.originalUrl, 'http://localhost').search,
    // `node:http` は、同じ名前のヘッダーを一つの文字列にする（つなぐか、`Authorization` のように一つ目だけを残す）。配列になるのは、リクエストでは使わない `Set-Cookie` だけである。
    headers: Object.fromEntries(Object.entries(request.headers).map(([name, value]) => [name, value?.toString()])),
    readBody: async () => (Buffer.isBuffer(request.body) ? new TextDecoder().decode(request.body) : ''),
  };
}

/**
 * OP の応答を、Fastify の `reply` に書き込んで送る。
 *
 * ボディは `Buffer` にして渡す。
 * 文字列のまま渡すと、Fastify が JSON の `Content-Type` に `charset` を足すからである。
 * ハンドラーが `reply` を返せるように `reply` を返す。返さないと、`onSend` フックが非同期のアプリで、Fastify が応答を二度送ろうとする。
 * ヘッダーの値は、`reply` に書き込む前に検査する。
 * ヘッダーに使えない値（登録された `redirect_uri` の ASCII でない文字など）を書き込んでから失敗すると、その値が `reply` に残り、アプリの `setErrorHandler()` の応答も送れなくなるからである。
 */
function sendResponse(reply: FastifyReply, { status, headers, cookies, body }: ProviderResponse): FastifyReply {
  for (const [name, value] of [...Object.entries(headers), ...cookies.map((cookie) => ['Set-Cookie', cookie] as const)]) validateHeaderValue(name, value);
  reply.status(status).headers(headers);
  if (cookies.length > 0) reply.header('Set-Cookie', cookies);
  return reply.send(body ? Buffer.from(body) : undefined);
}
