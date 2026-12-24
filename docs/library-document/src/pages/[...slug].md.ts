/**
 * ドキュメントの各ページを、Markdown のまま返す（`/guides/cli/` なら `/guides/cli.md`）。
 *
 * AI にページを読ませるときに、HTML の代わりにこの URL を渡す。
 */
import type { APIRoute, GetStaticPaths } from 'astro';
import { markdownPages, renderPage, type MarkdownPage } from '../lib/markdown-pages';

export const getStaticPaths: GetStaticPaths = async () => {
  const pages = await markdownPages();
  return pages.map((page) => ({ params: { slug: page.slug }, props: { page } }));
};

export const GET: APIRoute<{ page: MarkdownPage }> = ({ props }) =>
  new Response(renderPage(props.page), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
