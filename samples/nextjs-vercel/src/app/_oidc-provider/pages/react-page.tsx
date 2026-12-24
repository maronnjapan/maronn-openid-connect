/**
 * The React pages of the OP (login, consent): what a page takes, what it is
 * answered with, and what is the same for each of them. handlePage()
 * (handle.ts) runs a page, and the file of the framework renders the answer.
 */
import type { ComponentType, ReactNode } from 'react';
import type { EndpointInput } from '../endpoints/handler';
import { ErrorView } from '../error-view';
import type { ProviderRequest } from '../http';

/** What the provider hands to a page for one request. */
export interface PageInput extends EndpointInput {
  /**
   * Loads a script of another site after React has taken over the page, so
   * the script may change the elements React rendered (the "Sign in with
   * Google" button). How to do that differs by framework, so the file of the
   * framework gives the component.
   */
  Script: ComponentType<{ src: string }>;
}

/** Where a page sends the browser instead of showing a screen. */
export interface PageRedirect {
  redirectTo: string;
}

/** One React page of the provider. */
export interface ProviderPage {
  /** The path, without a trailing slash and without parameters. */
  path: string;
  /**
   * Renders the page for one request. It returns undefined when this browser
   * is not in the middle of an authorization request, and a PageRedirect when
   * a function of steps.config.ts answered in place of the screen.
   */
  render: (input: PageInput) => Promise<ReactNode | PageRedirect | undefined>;
}

/**
 * The answer to a request of a React page, which the file of the framework
 * sends. A framework that lets a page choose its status and headers sends
 * `status`, and `Cache-Control: no-store`: the form carries the CSRF token of
 * this browser. Next.js lets a page choose neither: it sends no-store for a
 * page rendered per request, and answers a 503 with 200.
 */
export interface PageAnswer {
  /** 200, 307 for a redirect, 404 when there is no screen to show to this browser, 503 when the signing keys cannot be used. */
  status: 200 | 307 | 404 | 503;
  /** The screen. Left out with 404, which the framework answers with its not-found screen. */
  screen?: ReactNode;
  /** The URL to redirect to, with 307 only. */
  redirectTo?: string;
}

/**
 * 画面の代わりに、同じクエリを付けた `path` へ移すことを表す値を返す。
 *
 * `steps.config.ts` の関数が、画面の代わりに応答を返したときに使う。
 * ページは画面を描くだけで、ステータスもヘッダーも本文も決められないので、応答を送るのは `path` のルートである。
 */
export function redirectFromPage(issuer: string, path: string, request: ProviderRequest): PageRedirect {
  return { redirectTo: pageUrl(issuer, path, request) };
}

/**
 * リクエストのクエリを付けた、`path` の URL を返す。
 *
 * URL は `issuer`（設定の `issuer`）の上に組み立て、リクエストの URL は使わない（OIDC Discovery 1.0 §3）。
 */
export function pageUrl(issuer: string, path: string, request: ProviderRequest): string {
  const url = new URL(path, issuer);
  url.search = new URLSearchParams(request.query).toString();
  return url.toString();
}

/**
 * 画面を描画し、ステータスコードと一緒に返す。
 *
 * このブラウザに見せる画面がなければ、画面のない 404 を返す。
 * 署名鍵を使えないとき（`input` が `undefined` のとき）は、OP のほかのエンドポイントも処理を止めるので、ページを描画せずに、`server_error` のエラー画面を 503 で返す。
 */
export async function renderPage(page: ProviderPage, input: PageInput | undefined): Promise<PageAnswer> {
  if (input === undefined) {
    return { status: 503, screen: <ErrorView error="server_error" description="Failed to load signing key" /> };
  }
  const screen = await page.render(input);
  if (screen === undefined) return { status: 404 };
  return isPageRedirect(screen) ? { status: 307, redirectTo: screen.redirectTo } : { status: 200, screen };
}

/** ページの結果が、画面ではなく移す先かを返す。 */
function isPageRedirect(result: ReactNode | PageRedirect): result is PageRedirect {
  return typeof result === 'object' && result !== null && 'redirectTo' in result;
}
