/**
 * The provider on Express: the one file of the provider that knows the framework.
 *
 * It registers the paths of the provider, turns the request of Express into
 * the values the provider takes (toProviderRequest()), and sends the values
 * the provider answers with (sendResponse()). Everything between the two
 * mappers (CORS, the HTTP methods of a path, the endpoints, the screens) is
 * the provider's own (app.ts) and runs on any framework.
 *
 * To move to another framework, write this file for it: register the same
 * paths and write the same two mappers.
 */
import { text } from 'node:stream/consumers';
import type { Express, NextFunction, Request as ExpressRequest, Response as ExpressResponse } from 'express';
import { createProvider, type OidcProviderAppOptions } from '../oidc-provider/app.js';
import type { ProviderRequest, ProviderResponse } from '../oidc-provider/http.js';

export type ApplyOidcOptions = OidcProviderAppOptions;

/**
 * 既存の Express のアプリに OP を組み込む。
 *
 * OP の各パスを、すべての HTTP メソッドを受け付けるルートとして登録する。
 * 受け付けない HTTP メソッドへの 405 とプリフライトへの応答は OP が返すので、ここではメソッドを選ばない。
 * 処理の途中で投げられたエラーは `next()` に渡す。
 *
 * @example
 * ```ts
 * import express from 'express';
 * import { applyOidc } from './oidc-provider/express.js';
 *
 * const app = express();
 * applyOidc(app, { signingKeyProvider: yourProvider, config: { issuer: 'https://op.example.com' } });
 * ```
 */
export function applyOidc(app: Express, options: ApplyOidcOptions): void {
  const provider = createProvider(options);
  for (const route of provider.routes) {
    app.all(route.path, async (req: ExpressRequest, res: ExpressResponse, next: NextFunction) => {
      try {
        sendResponse(res, await provider.handle(route, toProviderRequest(req)));
      } catch (error) {
        next(error);
      }
    });
  }
}

/**
 * Express のリクエストを、OP が受け取る値に変換して返す。
 *
 * ボディは OP がストリームから読む。
 * アプリのミドルウェア（`express.urlencoded()` など）が先に読んでいればもう読めないので、空のボディとして扱わずにエラーを投げる。
 */
function toProviderRequest(req: ExpressRequest): ProviderRequest {
  if (req.readableDidRead) {
    throw new Error('The body of the request was already read: call applyOidc() before app.use() of a body parser');
  }
  return {
    method: req.method,
    // クエリだけを使うので、オリジンは何でもよい。
    query: new URL(req.originalUrl, 'http://localhost').search,
    // `node:http` は、同じ名前のヘッダーを一つの文字列にする（つなぐか、`Authorization` のように一つ目だけを残す）。配列になるのは、リクエストでは使わない `Set-Cookie` だけである。
    headers: Object.fromEntries(Object.entries(req.headers).map(([name, value]) => [name, value?.toString()])),
    readBody: () => text(req),
  };
}

/**
 * OP の応答を、Express のレスポンスに書き込んで送る。
 *
 * `res.send()` は、`Content-Type` に `charset` を足し、`ETag` を付けるので使わない。
 */
function sendResponse(res: ExpressResponse, { status, headers, cookies, body }: ProviderResponse): void {
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  if (cookies.length > 0) res.setHeader('Set-Cookie', cookies);
  res.status(status).end(body ?? undefined);
}
