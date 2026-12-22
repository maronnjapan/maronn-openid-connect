/**
 * The provider on Express: the one file of the provider that knows the framework.
 *
 * It registers the paths of the provider, turns the request of Express into
 * the values the provider takes (toProviderRequest()), and writes the
 * Response of the provider to the response of Express (writeWebResponse() of
 * node-adapter.ts). Everything between the two (CORS, the HTTP methods of a
 * path, the endpoints, the screens) is the provider's own (app.ts) and runs
 * on any framework.
 *
 * To move to another framework, write this file for it: register the same
 * paths and write the same two mappers. node-adapter.ts converts the request
 * and the response of node:http, so a framework on Node.js can use it too.
 */
import type { Express, NextFunction, Request as ExpressRequest, Response as ExpressResponse } from 'express';
import { createProvider, type OidcProviderAppOptions } from '../oidc-provider/app.js';
import type { ProviderRequest } from '../oidc-provider/edge.js';
import { toWebRequest, writeWebResponse } from './node-adapter.js';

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
  // OP 自身のオリジンには、公開している `issuer` を使う（OIDC Discovery 1.0 §3）。
  // `node-adapter.ts` は、リクエストの `Host` ヘッダーから求めたオリジンを使わず、この値に置き換える。
  // `issuer` が設定されていなければ `http://localhost` を使う。
  const baseUrl = options.config?.issuer ?? 'http://localhost';

  for (const route of provider.routes) {
    app.all(route.path, async (req: ExpressRequest, res: ExpressResponse, next: NextFunction) => {
      try {
        await writeWebResponse(res, await provider.handle(route, toProviderRequest(req, baseUrl)));
      } catch (error) {
        next(error);
      }
    });
  }
}

/** Express のリクエストを、OP が受け取る値に変換して返す。 */
function toProviderRequest(req: ExpressRequest, baseUrl: string): ProviderRequest {
  return { request: toWebRequest(req, baseUrl) };
}
