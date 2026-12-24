/**
 * AI 向けの目次（llms.txt）を返す。
 *
 * サイドバーと同じ組と順番で、各ページの題、Markdown の URL、説明を並べる。
 */
import type { APIRoute } from 'astro';
import { groupedPages, markdownPages, rootUrlOf } from '../lib/markdown-pages';

export const GET: APIRoute = async () => {
  const rootUrl = rootUrlOf();
  const groups = groupedPages(await markdownPages());
  const lines = [
    '# Maronn OpenID Connect',
    '',
    '> OpenID Provider（OpenID Connect と OAuth 2.1 の認可サーバー）のコードを、自分のプロジェクトに生成する CLI のドキュメント。生成されるコードは、選んだフレームワークのほかに外部のパッケージを使わず、利用者が読んで書き換えられる。認証と認可の仕様を、動く OP で素早く検証するためのライブラリである。',
    '',
    `どのページも、URL の末尾の \`/\` を \`.md\` に替えると Markdown で読める。全ページを 1 つにつないだファイルは ${rootUrl}/llms-full.txt にある。`,
    '',
  ];
  for (const group of groups) {
    lines.push(`## ${group.label}`, '', group.summary, '');
    for (const page of group.pages) {
      lines.push(`- [${page.title}](${rootUrl}/${page.slug}.md)${page.description ? `: ${page.description}` : ''}`);
    }
    lines.push('');
  }
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
