/**
 * The provider on Next.js: the one file of _oidc-provider/ that knows the
 * framework.
 *
 * Next.js routes by the file system, so the paths of the provider are the
 * route.ts and page.tsx files of app/. Each of them names its endpoint and
 * hands it to one of the two functions below, which turn the request of
 * Next.js into the values the provider takes and the answer of the provider
 * into that of Next.js:
 *
 * - routeHandlers(): a route.ts, whose Route Handlers take and return the
 *   standard Request and Response
 * - pageComponent(): a page.tsx (login, consent), which has no Request
 *   (toPageRequest() builds one from the headers and the query) and renders
 *   React
 *
 * Everything between them (CORS, the HTTP methods of a path, the endpoints,
 * the screens) is the provider's own (handle.ts) and imports nothing of
 * Next.js.
 *
 * To move to another framework, write this file for it, register the same
 * paths, and leave the rest of _oidc-provider/ as it is. Next.js does two
 * more things by the place of a file, so write them for that framework too:
 *
 * - /oidc-error, the page the endpoints send the browser to with an error,
 *   is oidc-error/page.tsx. It shows ErrorView (error-view.tsx) with the
 *   error and error_description of its query.
 * - The status and the headers of a React page: see PageAnswer
 *   (pages/react-page.tsx).
 */
import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import Script from 'next/script';
import type { ProviderRoute } from './endpoints/handler';
import { handlePage, handleRequest } from './handle';
import type { ProviderPage } from './pages/react-page';
import { issuer } from './provider';

/** A Route Handler of Next.js. */
export type RouteHandler = (request: Request) => Promise<Response>;

/**
 * The Route Handlers of a route: one for each HTTP method the path accepts,
 * and OPTIONS for a route with a CORS policy, which answers its preflight.
 */
export type RouteHandlers<Route extends ProviderRoute> = Readonly<
  Record<keyof Route['handlers'] | (Route extends { cors: string } ? 'OPTIONS' : never), RouteHandler>
>;

/** What Next.js hands to a page: its query, a name with one value or with several when it was repeated. */
export interface PageProps {
  searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}

/**
 * エンドポイントのルートから、`route.ts` が export する Next.js のルートハンドラを作って返す。
 *
 * 作るのは、ルートが受け付ける HTTP メソッドごとの関数と、`cors` のあるルートではプリフライトに応答する `OPTIONS` である。
 * どの関数も、リクエストを `handleRequest()` に渡し、返った `Response` で応答する。
 * export していない HTTP メソッドには、Next.js が 405 で応答する。
 *
 * @example
 * ```ts
 * export const { POST, OPTIONS } = routeHandlers(tokenRoute);
 * ```
 */
export function routeHandlers<const Route extends ProviderRoute>(route: Route): RouteHandlers<Route> {
  const handler: RouteHandler = (request) => handleRequest(route, request);
  const methods = [...Object.keys(route.handlers), ...(route.cors === undefined ? [] : ['OPTIONS'])];
  return Object.fromEntries(methods.map((method) => [method, handler])) as RouteHandlers<Route>;
}

/**
 * OP の画面から、`page.tsx` が default export する Next.js のページを作って返す。
 *
 * ページは、ヘッダーとクエリを `toPageRequest()` で `Request` にして `handlePage()` に渡し、返った画面を描画する。
 * 応答が 404 なら `notFound()` を呼び、同じディレクトリの `not-found.tsx` を 404 で表示させる。
 *
 * @example
 * ```tsx
 * export default pageComponent(loginPage);
 * ```
 */
export function pageComponent(page: ProviderPage): (props: PageProps) => Promise<ReactNode> {
  return async function Page({ searchParams }) {
    const request = toPageRequest(page, await headers(), await searchParams);
    const { status, screen } = await handlePage(page, request, Script);
    return status === 404 ? notFound() : screen;
  };
}

/**
 * ページが受け取るヘッダーとクエリから、ほかのエンドポイントと同じ `Request` を作って返す。
 *
 * Next.js のページは `Request` を受け取らない。
 * `Request` にすれば、画面は Cookie とクエリを、ルートハンドラと同じマッパー（request.ts）で取り出せる。
 * URL のオリジンには、`Host` ヘッダーの値ではなく設定の `issuer` を使う。
 * クエリに同じ名前が複数あれば、そのすべてを URL に入れる。
 */
function toPageRequest(page: ProviderPage, requestHeaders: Headers, query: Awaited<PageProps['searchParams']>): Request {
  const url = new URL(page.path, issuer);
  for (const [name, value] of Object.entries(query)) {
    for (const item of [value ?? []].flat()) url.searchParams.append(name, item);
  }
  return new Request(url, { headers: [...requestHeaders] });
}
