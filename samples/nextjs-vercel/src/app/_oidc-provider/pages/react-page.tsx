/**
 * The React pages of the OP (login, consent): what a page takes, and what is
 * the same for each of them. The file of the framework (nextjs.ts) hands the
 * request over and renders what renderPage() returns.
 */
import type { ComponentType, ReactNode } from 'react';
import type { EndpointInput } from '../endpoints/handler';
import { ErrorView } from '../error-view';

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

/** One React page of the provider. */
export interface ProviderPage {
  /** The path, without a trailing slash and without parameters. */
  path: string;
  /**
   * Renders the page for one request. It returns undefined when this browser
   * is not in the middle of an authorization request: the framework answers
   * with its not-found screen then (404).
   */
  render: (input: PageInput) => Promise<ReactNode | undefined>;
}

/**
 * 画面を描画して返し、このブラウザに見せる画面がなければ `undefined` を返す。
 *
 * `inputOf()` が、画面に渡す値を組み立てる。
 * 署名鍵を使えないとき（`inputOf()` が `undefined` を返したとき）は、OP のほかのエンドポイントも処理を止めるので、代わりに `server_error` のエラー画面を返す。
 * ページはステータスコードを選べないので、このときのステータスは 503 にならない。
 */
export async function renderPage(
  page: ProviderPage,
  inputOf: () => Promise<PageInput | undefined>,
): Promise<ReactNode | undefined> {
  const input = await inputOf();
  if (input === undefined) return <ErrorView error="server_error" description="Failed to load signing key" />;
  return page.render(input);
}
