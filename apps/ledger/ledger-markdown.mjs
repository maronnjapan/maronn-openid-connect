/**
 * 台帳のページの Markdown を、読む人が「いまどこを見ているか」を図で追える形に変えるプラグイン。
 * Astro の Markdown の処理系（Sätteri）の、Markdown の木（mdast）に対するプラグインである（astro.config.mjs）。
 *
 * 1. ```mermaid のコードブロックを、ブラウザが図に描く要素に変える（描くのは src/scripts/diagrams.ts）。
 * 2. 対応のページの「全体像」の図は、箱から、その箱を扱う実装方針のページへ移れるようにする。
 * 3. 実装方針とケースのページでは、「いま見ているところ」の見出しの下に、対応の「全体像」の図を差し込み、
 *    そのページが扱う箱（front matter の focus）に色を付ける。図を対応のページに一つだけ書けば、
 *    どのページでも同じ図の上で現在地が分かる。
 * 4. どのページも最初に持つ二つの節（このページを読む目的、判断してほしいこと）を、一つの枠で囲む。
 * 5. 日本語の文と文の間の改行を、空白にしない。記録は一文ごとに改行して書けるので、差分が文の単位になる。
 * 6. 条文の引用の最後の行（`— RFC 6749 §4.1.2`）を、原文のページの同じ節へのリンクにする（specs.mjs）。
 *    引用の文言が写しと同じことは scripts/lint-ledger.mjs が確かめるので、読む人はリンクから原文の前後を読める。
 *
 * 図や枠は、HTML の文字列ではなく、要素の名前と属性を持つ節点として足す。Markdown と MDX のどちらでも通る。
 * 対応のページの図と focus を読むのはページを変換するときなので、dev サーバーを動かしたまま対応の図を直したときは、
 * 子のページを保存し直すか、dev サーバーを起動し直すと、子のページの図に出る。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { specUrlOf } from './specs.mjs';
import { BRIEF_HEADINGS, FOCUS_HEADING, LEDGER_DIRECTORY, diagramNodes, ledgerTree, overviewOf } from './tree.mjs';

/** 図の中で、この対応が変える箱に付ける class。対応のページが `箱:::changed` と書く。 */
export const CHANGED_CLASS = 'changed';
/** 図の中で、そのページが扱う箱に付ける class。プラグインが focus から付ける。 */
export const FOCUS_CLASS = 'focus';

// 明るい背景でも暗い背景でも読めるように、色は主題に依らず決める。
const CLASS_DEFINITIONS = [
  `classDef ${CHANGED_CLASS} stroke:#d97706,stroke-width:3px;`,
  `classDef ${FOCUS_CLASS} fill:#fde68a,stroke:#b45309,stroke-width:4px,color:#1f2937;`,
];

/** Mermaid の文字列に入れる文字から、文字列を閉じる引用符を除く。 */
function quoted(text) {
  return text.replaceAll('"', '”');
}

/**
 * 図のソースに、変える箱と扱う箱の色の定義、扱う箱の指定、箱からページへのリンクを足して返す。
 * 図に無い箱の名前は使わない。名前の誤りは scripts/lint-ledger.mjs が知らせる。
 */
export function decorateDiagram(source, { focus = [], links = [] } = {}) {
  const nodes = diagramNodes(source);
  const focused = focus.filter((id) => nodes.has(id));
  const linked = links.filter(({ node }) => nodes.has(node));
  return [
    source.trimEnd(),
    ...CLASS_DEFINITIONS,
    ...(focused.length > 0 ? [`class ${focused.join(',')} ${FOCUS_CLASS};`] : []),
    ...linked.map(({ node, href, title }) => `click ${node} href "${quoted(href)}" "${quoted(title)}"`),
  ].join('\n');
}

/** 行の終わりにあると、次の行との間に空白を入れない全角の約物。 */
const CLOSING_MARKS = '。、．，！？：；）」』】';
/** 行の始めにあると、前の行との間に空白を入れない全角の約物。 */
const OPENING_MARKS = '（「『【';

const isWide = (character) => character !== undefined && character.codePointAt(0) > 0x7f;

/**
 * 段落の中の改行のうち、日本語の文をつなぐものを除く。
 * Markdown は段落の中の改行を空白にするので、一文ごとに改行した記録は、そのままでは文と文の間に空白が入る。
 * 除くのは、全角の文字どうしの間の改行と、全角の約物の後ろ・全角の開き括弧の前の改行である。
 * 英数字と全角の文字の間の改行は、語の区切りの空白になるので残す。
 */
export function joinJapaneseLines(text) {
  return text.replace(/\n/g, (newline, at) => {
    const before = at > 0 ? [...text.slice(0, at)].at(-1) : undefined;
    const after = [...text.slice(at + 1, at + 3)][0];
    const joins =
      (isWide(before) && isWide(after)) ||
      (before !== undefined && CLOSING_MARKS.includes(before)) ||
      (after !== undefined && OPENING_MARKS.includes(after));
    return joins ? '' : newline;
  });
}

/** HTML の要素になる節点。Sätteri は、data.hName の名前と data.hProperties の属性で要素にする。 */
function element(tagName, properties, children) {
  return { type: 'ledgerElement', data: { hName: tagName, hProperties: properties }, children };
}

/** 図の下の説明の一項目。色の見本と、その意味である。 */
function legendItem(className, text) {
  return element('span', { className: ['ledger-legend-item'] }, [
    element('span', { className: ['ledger-legend-swatch', className], ariaHidden: 'true' }, []),
    { type: 'text', value: text },
  ]);
}

/**
 * 図の節点。ブラウザが描くまでは Mermaid のソースが見える。captions は図の下に並べる説明である。
 * 行頭の字下げは要素の中の文字から落ちるので、ソースは属性（data-source）にも持たせ、描くときはそちらを読む。
 */
export function figureNode(source, captions = []) {
  return element('figure', { className: ['ledger-figure', 'not-content'] }, [
    element('pre', { className: ['ledger-diagram'], dataSource: source }, [{ type: 'text', value: source }]),
    ...(captions.length > 0 ? [element('figcaption', {}, captions)] : []),
  ]);
}

/** 引用の最後の行の書き方。`— ` の後に出典（`RFC 6749 §4.1.2`）が続く。 */
const QUOTE_SOURCE = /^—\s+(.+?)\s*$/;

/**
 * 引用の出典の段落。出典が原文のページの節を指せるなら、出典をそのページへのリンクにする。
 * 指せない出典（知らない仕様）は文字のまま残す。
 */
export function quoteSourceNode(source) {
  const url = specUrlOf(source);
  const label = { type: 'text', value: source };
  return element('p', { className: ['ledger-quote-source'] }, [
    { type: 'text', value: '— ' },
    url === undefined ? label : element('a', { href: url, title: `${source} の原文` }, [label]),
  ]);
}

/** ページのファイルの場所から、台帳の中の位置を返す。記録でなければ undefined。 */
export function placeOfFile(path, directory = LEDGER_DIRECTORY) {
  const segments = relative(directory, path).split(sep);
  if (segments[0] === '..' || segments.some((segment) => segment === '')) return undefined;
  const name = segments.at(-1).replace(/\.mdx?$/, '');
  if (segments.length === 2 && name === 'index') return { kind: 'work', work: segments[0] };
  if (segments.length === 3 && name === 'index') return { kind: 'plan', work: segments[0], plan: segments[1] };
  if (segments.length === 3) return { kind: 'case', work: segments[0], plan: segments[1], name };
  return undefined;
}

/** 対応の図の箱から、その箱を扱う実装方針のページへのリンク。同じ箱を扱う方針が複数あれば、読む順で最初の方針へ移る。 */
export function planLinks(work, base) {
  const links = [];
  for (const plan of work?.plans ?? []) {
    for (const node of plan.focus) {
      if (!links.some((link) => link.node === node)) links.push({ node, href: `${base}/${plan.id}/`, title: `実装方針：${plan.title}` });
    }
  }
  return links;
}

/** 実装方針かケースのページが扱う箱。対応のページと、記録でないページでは空である。 */
export function focusOf(work, place) {
  const plan = work?.plans.find(({ name }) => name === place?.plan);
  if (place?.kind === 'plan') return plan?.focus ?? [];
  if (place?.kind === 'case') return plan?.cases.find(({ name }) => name === place.name)?.focus ?? [];
  return [];
}

/** 対応のページの「全体像」の図を、いまのファイルから読む。無ければ undefined。 */
function overviewOfWork(work, directory) {
  const file = ['index.md', 'index.mdx'].map((name) => join(directory, work, name)).find((path) => existsSync(path));
  return file === undefined ? undefined : overviewOf(readFileSync(file, 'utf8'));
}

const LEGEND_CHANGED = () => legendItem('ledger-legend-changed', 'この対応が変えた部分');
const LEGEND_FOCUS = () => legendItem('ledger-legend-focus', 'このページが扱う部分');
const LEGEND_LINKS = () => ({ type: 'text', value: '箱を選ぶと、その部分の実装方針のページへ移ります。' });

/**
 * 台帳のページを変換するプラグイン。base はサイトを置く場所（astro.config.mjs の base）で、
 * 図の箱からページへのリンクに使う。directory は台帳のページを置くディレクトリである。
 * 返すのは、ページごとにプラグインを作る関数で、Sätteri がページのファイルの場所を渡して呼ぶ。
 */
export function ledgerMarkdown({ base = '/', directory = LEDGER_DIRECTORY } = {}) {
  const root = base.replace(/\/$/, '');
  return ({ fileURL }) => {
    const place = fileURL?.protocol === 'file:' ? placeOfFile(fileURLToPath(fileURL), directory) : undefined;
    const work = place ? ledgerTree(directory).find(({ name }) => name === place.work) : undefined;
    const links = planLinks(work, root);
    const overview = place ? overviewOfWork(place.work, directory) : undefined;
    const usesChanged = (source) => source.includes(`:::${CHANGED_CLASS}`);

    return {
      name: 'ledger',

      // 3, 4: 見出しの並びを見て、対応の図を差し込み、最初の二つの節を枠で囲む。
      before(tree, ctx) {
        const children = [...tree.children];
        const headingAt = (text, from = 0) =>
          children.findIndex((node, index) => index >= from && node.type === 'heading' && node.depth === 2 && ctx.textContent(node).trim() === text);

        if (place && place.kind !== 'work' && overview !== undefined) {
          const at = headingAt(FOCUS_HEADING);
          if (at >= 0) {
            const captions = [LEGEND_FOCUS(), ...(usesChanged(overview) ? [LEGEND_CHANGED()] : []), ...(links.length > 0 ? [LEGEND_LINKS()] : [])];
            ctx.insertAfter(children[at], figureNode(decorateDiagram(overview, { focus: focusOf(work, place), links }), captions));
          }
        }

        const first = headingAt(BRIEF_HEADINGS[0]);
        const second = first < 0 ? -1 : headingAt(BRIEF_HEADINGS[1], first + 1);
        if (second > first) {
          const next = children.findIndex((node, index) => index > second && node.type === 'heading' && node.depth === 2);
          const brief = children.slice(first, next < 0 ? children.length : next);
          ctx.replaceNode(brief[0], element('section', { className: ['ledger-brief'] }, brief));
          for (const node of brief.slice(1)) ctx.removeNode(node);
        }
      },

      // 1, 2: Mermaid のコードブロックを図にする。対応の「全体像」の図は、箱から実装方針へ移れるようにする。
      code(node, ctx) {
        if (node.lang !== 'mermaid') return;
        const isOverview = place?.kind === 'work' && overview !== undefined && node.value.trim() === overview.trim();
        const captions = [
          ...(usesChanged(node.value) ? [LEGEND_CHANGED()] : []),
          ...(isOverview && links.length > 0 ? [LEGEND_LINKS()] : []),
        ];
        ctx.replaceNode(node, figureNode(decorateDiagram(node.value, isOverview ? { links } : {}), captions));
      },

      // 6: 条文の引用の最後の段落が出典なら、原文の節へのリンクにし、引用に印を付ける。
      blockquote(node, ctx) {
        const last = node.children.at(-1);
        if (node.children.length < 2 || last?.type !== 'paragraph') return;
        const source = QUOTE_SOURCE.exec(ctx.textContent(last))?.[1];
        if (source === undefined) return;
        ctx.replaceNode(last, quoteSourceNode(source));
        ctx.setField(node, 'data', { ...node.data, hProperties: { ...node.data?.hProperties, className: ['ledger-quote'] } });
      },

      // 5: 日本語の文と文の間の改行を除く。
      text(node, ctx) {
        const joined = joinJapaneseLines(node.value);
        if (joined !== node.value) ctx.setField(node, 'value', joined);
      },
    };
  };
}
