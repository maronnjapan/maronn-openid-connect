/**
 * How the provider answers what the file of the framework (nextjs.ts) hands
 * over: a request of a route (handleRequest()) and a request of a React page
 * (handlePage()). Both run with the dependencies of provider.ts, and take the
 * request as plain values (ProviderRequest), so they are the same on every
 * framework.
 */
import type { EndpointInput, ProviderRoute } from './endpoints/handler';
import { serveRoute } from './endpoints/serve';
import type { ProviderRequest, ProviderResponse } from './http';
import { renderPage, type PageAnswer, type PageInput, type ProviderPage } from './pages/react-page';
import { corsOrigins, dependencies, edge } from './provider';

/**
 * ルートのパスに届いたリクエストに応答する。
 *
 * CORS、HTTP メソッドの検査、依存の組み立て、エンドポイントの処理を順に行う（`serveRoute()`）。
 */
export function handleRequest(route: ProviderRoute, request: ProviderRequest): Promise<ProviderResponse> {
  return serveRoute(route, request, { corsOrigins, inputOf: () => inputOf(request) });
}

/**
 * React のページのリクエストに、画面とステータスコードで応答する。
 *
 * `Script` には、React がページを引き継いだ後に外部のスクリプトを読み込む、フレームワークのコンポーネントを渡す。
 */
export async function handlePage(
  page: ProviderPage,
  request: ProviderRequest,
  Script: PageInput['Script'],
): Promise<PageAnswer> {
  const input = await inputOf(request);
  return renderPage(page, input && { ...input, Script });
}

/** ハンドラーと画面に渡す値を組み立てて返し、署名鍵を使えなければ `undefined` を返す。 */
async function inputOf(request: ProviderRequest): Promise<EndpointInput | undefined> {
  const deps = await dependencies();
  return deps && { request, deps, edge };
}
