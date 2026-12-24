/**
 * ドキュメントのページを、Markdown のまま公開するための関数。
 *
 * AI は HTML より Markdown のほうが読みやすいので、ページごとの `.md`（src/pages/[...slug].md.ts）、
 * 目次の `llms.txt`、全ページをつないだ `llms-full.txt` を、同じ関数から作る。
 */
import { getCollection, type CollectionEntry } from 'astro:content';
import { navigation } from '../../navigation.mjs';

/** Markdown で公開するページ 1 つ。 */
export interface MarkdownPage {
  /** ページの URL のパス（`guides/cli`）。 */
  slug: string;
  title: string;
  description: string | undefined;
  /** frontmatter を除いた本文。相対リンクは絶対 URL に直してある。 */
  body: string;
  /** サイドバーの並び順（`sidebar.order`）。無ければ undefined。 */
  order: number | undefined;
}

/**
 * サイトの URL と base を合わせた、末尾に `/` のない URL を返す（`https://example.com/docs`）。
 *
 * astro.config.mjs の `site` と `base` から作る。
 */
export function rootUrlOf(): string {
  const base = import.meta.env.BASE_URL.replace(/\/+$/, '');
  return `${new URL(import.meta.env.SITE).origin}${base}`;
}

/** コレクションの id（`guides/cli`、`experimental/index`、`index`）を、URL のパスにする。 */
function slugOf(entry: CollectionEntry<'docs'>): string {
  return entry.id === 'index' ? '' : entry.id.replace(/\/index$/, '');
}

/**
 * 本文の相対リンクを絶対 URL にする。
 *
 * 本文のリンクは、HTML のページ（`/guides/cli/`）から見た相対パスで書いてある。`.md` の URL（`/guides/cli.md`）は
 * 階層が 1 つ浅いので、そのままでは別のページを指す。そこで、HTML のページの URL を基準に解決し、
 * リンク先がドキュメントのページなら、そのページの `.md` の URL にする。コードブロックの中は変えない。
 */
function absolutize(body: string, slug: string, rootUrl: string, slugs: ReadonlySet<string>): string {
  const pageUrl = `${rootUrl}/${slug === '' ? '' : `${slug}/`}`;
  let inFence = false;
  return body
    .split('\n')
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        inFence = !inFence;
        return line;
      }
      if (inFence) return line;
      return line.replace(/(?<!!)\[([^\]]*)\]\(([^)\s]+)\)/g, (match, text: string, href: string) => {
        if (/^([a-z][a-z0-9+.-]*:|#|\/\/)/i.test(href)) return match;
        const resolved = new URL(href, pageUrl);
        const path = resolved.pathname.startsWith(`${new URL(rootUrl).pathname}/`)
          ? resolved.pathname.slice(new URL(rootUrl).pathname.length + 1).replace(/\/+$/, '')
          : undefined;
        if (path !== undefined && path !== '' && slugs.has(path)) return `[${text}](${rootUrl}/${path}.md${resolved.hash})`;
        return `[${text}](${resolved.href})`;
      });
    })
    .join('\n');
}

/**
 * Markdown で公開するページを、サイドバーと同じ順に返す。
 *
 * トップページ（カードを並べた mdx）と下書きは含めない。サイドバーに無いページは末尾に並べる。
 */
export async function markdownPages(): Promise<MarkdownPage[]> {
  const rootUrl = rootUrlOf();
  const entries = (await getCollection('docs')).filter((entry) => slugOf(entry) !== '' && !entry.data.draft && typeof entry.body === 'string');
  const slugs = new Set(entries.map(slugOf));
  const pages = entries.map((entry) => ({
    slug: slugOf(entry),
    title: entry.data.title,
    description: entry.data.description,
    body: absolutize(entry.body ?? '', slugOf(entry), rootUrl, slugs).trim(),
    order: entry.data.sidebar.order,
  }));
  return groupedPages(pages).flatMap((group) => group.pages);
}

/** サイドバーの組ごとに、その組のページを並べて返す。どの組にも無いページは「その他」に入れる。 */
export function groupedPages(pages: MarkdownPage[]): { label: string; summary: string; pages: MarkdownPage[] }[] {
  const bySlug = new Map(pages.map((page) => [page.slug, page]));
  const used = new Set<string>();
  const groups = navigation.map((group) => {
    const members = group.directory
      ? pages
          .filter((page) => page.slug === group.directory || page.slug.startsWith(`${group.directory}/`))
          .sort((a, b) => (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER) || a.slug.localeCompare(b.slug))
      : (group.items ?? []).flatMap((item) => bySlug.get(item.slug) ?? []);
    for (const page of members) used.add(page.slug);
    return { label: group.label, summary: group.summary, pages: members };
  });
  const rest = pages.filter((page) => !used.has(page.slug));
  if (rest.length > 0) groups.push({ label: 'その他', summary: 'サイドバーに載せていないページ。', pages: rest });
  return groups.filter((group) => group.pages.length > 0);
}

/** ページ 1 つを、題と説明を先頭に付けた Markdown にする。 */
export function renderPage(page: MarkdownPage): string {
  const lead = page.description ? `\n> ${page.description}\n` : '';
  return `# ${page.title}\n${lead}\n${page.body}\n`;
}
