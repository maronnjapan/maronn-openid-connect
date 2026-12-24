/**
 * 全ページを 1 つにつないだ Markdown（llms-full.txt）を返す。
 *
 * ページは llms.txt と同じ順に並べ、ページごとに、元のページの URL を添える。
 */
import type { APIRoute } from 'astro';
import { markdownPages, renderPage, rootUrlOf } from '../lib/markdown-pages';

export const GET: APIRoute = async () => {
  const rootUrl = rootUrlOf();
  const pages = await markdownPages();
  const body = pages.map((page) => `<!-- ${rootUrl}/${page.slug}/ -->\n\n${renderPage(page)}`).join('\n---\n\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
