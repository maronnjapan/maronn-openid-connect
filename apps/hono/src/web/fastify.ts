/**
 * The provider on Fastify: the one file of the provider that knows the framework.
 *
 * It registers the paths of the provider, turns the request of Fastify into
 * the values the provider takes (toProviderRequest()), and writes the
 * Response of the provider to the reply of Fastify (toFastifyReply()).
 * Everything between the two (CORS, the HTTP methods of a path, the
 * endpoints, the screens) is the provider's own (app.ts) and runs on any
 * framework.
 *
 * To move to another framework, write this file for it: register the same
 * paths and write the same two mappers. node-adapter.ts converts the request
 * and the response of node:http, so a framework on Node.js can use it too.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest, HTTPMethods } from 'fastify';
import { createProvider, type OidcProviderAppOptions } from '../oidc-provider/app.js';
import type { ProviderRequest } from '../oidc-provider/edge.js';
import { toWebRequest } from './node-adapter.js';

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
  // OP 自身のオリジンには、公開している `issuer` を使う（OIDC Discovery 1.0 §3）。
  // `node-adapter.ts` は、リクエストの `Host` ヘッダーから求めたオリジンを使わず、この値に置き換える。
  // `issuer` が設定されていなければ `http://localhost` を使う。
  const baseUrl = options.config?.issuer ?? 'http://localhost';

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
          toFastifyReply(reply, await provider.handle(route, toProviderRequest(request, baseUrl))),
      });
    }
  });
}

/**
 * Fastify のリクエストを、OP が受け取る値に変換して返す。
 *
 * ボディは、`applyOidc()` のプラグインがバイト列のまま受け取ったものを渡す。
 */
function toProviderRequest(request: FastifyRequest, baseUrl: string): ProviderRequest {
  const body = Buffer.isBuffer(request.body)
    ? (request.body.buffer.slice(
        request.body.byteOffset,
        request.body.byteOffset + request.body.byteLength,
      ) as ArrayBuffer)
    : undefined;
  return { request: toWebRequest(request.raw, baseUrl, body) };
}

/**
 * `Response` を Fastify の `reply` に書き込んで送る。
 *
 * ステータスコード、ヘッダー（`Set-Cookie` は一つずつ別のヘッダーにする）、最後まで読んだボディを書き込む。
 * 空のボディはボディなしで送るので、Fastify は `Content-Type: application/octet-stream` を付けない。
 */
async function toFastifyReply(reply: FastifyReply, response: Response): Promise<void> {
  reply.status(response.status);
  const setCookies = response.headers.getSetCookie();
  if (setCookies.length > 0) {
    reply.header('Set-Cookie', setCookies);
  }
  response.headers.forEach((value, name) => {
    if (name.toLowerCase() === 'set-cookie') return;
    reply.header(name, value);
  });
  const body = Buffer.from(await response.arrayBuffer());
  // 空のボディは、ボディなしで送る。
  // 空の `Buffer` を渡すと、`application/octet-stream` として送られてしまう。
  reply.send(body.byteLength === 0 ? undefined : body);
}
