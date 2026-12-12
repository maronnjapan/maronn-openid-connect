import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';
import { markdownToHtml } from 'satteri';
import { decorateDiagram, figureNode, focusOf, joinJapaneseLines, ledgerMarkdown, placeOfFile, planLinks, quoteSourceNode } from '../ledger-markdown.mjs';
import { ledgerTree } from '../tree.mjs';

const DIAGRAM = ['flowchart TD', '  request["リクエストを受ける"]', '  merge["パラメータを合わせる"]:::changed', '  mode{"モードを決める"}', '  request --> merge --> mode'].join('\n');

describe('decorateDiagram', () => {
  it('adds the colours of the changed and the focused boxes to every diagram', () => {
    const lines = decorateDiagram(DIAGRAM).split('\n');
    assert.deepEqual(lines.slice(0, 5), DIAGRAM.split('\n'));
    assert.deepEqual(lines.slice(5).map((line) => line.split(' ').slice(0, 2).join(' ')), ['classDef changed', 'classDef focus']);
  });

  it('colours the boxes the page is about and links the boxes to the pages of their plans', () => {
    const decorated = decorateDiagram(DIAGRAM, {
      focus: ['merge', 'mode'],
      links: [{ node: 'merge', href: '/work/merge-in-core/', title: '実装方針：core で "上書き" する' }],
    });
    assert.ok(decorated.includes('\nclass merge,mode focus;'));
    assert.ok(decorated.includes('\nclick merge href "/work/merge-in-core/" "実装方針：core で ”上書き” する"'));
  });

  it('leaves out the boxes the diagram does not have', () => {
    const decorated = decorateDiagram(DIAGRAM, { focus: ['missing'], links: [{ node: 'missing', href: '/a/', title: 'a' }] });
    assert.ok(!decorated.includes('class missing'));
    assert.ok(!decorated.includes('click missing'));
  });
});

describe('joinJapaneseLines', () => {
  it('joins the lines of Japanese sentences without a space', () => {
    assert.equal(joinJapaneseLines('ページです。\nこの対応は、実装を変えていません。'), 'ページです。この対応は、実装を変えていません。');
    assert.equal(joinJapaneseLines('合わせる\n処理'), '合わせる処理');
  });

  it('joins after a full-width mark and before a full-width opening bracket, whatever is on the other side', () => {
    assert.equal(joinJapaneseLines('確かめます。\n1 つめは'), '確かめます。1 つめは');
    assert.equal(joinJapaneseLines('そのため、\nOP は'), 'そのため、OP は');
    assert.equal(joinJapaneseLines('response_mode\n（JARM）'), 'response_mode（JARM）');
    assert.equal(joinJapaneseLines('拒否します。\n'), '拒否します。');
  });

  it('keeps the break between a Japanese word and an ASCII word, which becomes the space between them', () => {
    assert.equal(joinJapaneseLines('を使う\nresponse_mode は'), 'を使う\nresponse_mode は');
    assert.equal(joinJapaneseLines('The request\nobject'), 'The request\nobject');
    assert.equal(joinJapaneseLines('\nを呼びます'), '\nを呼びます');
  });
});

describe('figureNode', () => {
  it('keeps the source of the diagram in an attribute, since the text of an element loses its indentation', () => {
    const figure = figureNode(DIAGRAM, [{ type: 'text', value: '説明' }]);
    assert.equal(figure.data.hName, 'figure');
    const [pre, caption] = figure.children;
    assert.deepEqual(pre.data, { hName: 'pre', hProperties: { className: ['ledger-diagram'], dataSource: DIAGRAM } });
    assert.equal(caption.data.hName, 'figcaption');
  });

  it('has no caption when there is nothing to explain', () => {
    assert.equal(figureNode(DIAGRAM).children.length, 1);
  });
});

describe('quoteSourceNode', () => {
  it('links the source of a quotation to the section of the original', () => {
    const [dash, link] = quoteSourceNode('RFC 6749 §4.1.2').children;
    assert.equal(dash.value, '— ');
    assert.equal(link.data.hName, 'a');
    assert.equal(link.data.hProperties.href, 'https://www.rfc-editor.org/rfc/rfc6749.html#section-4.1.2');
    assert.equal(link.children[0].value, 'RFC 6749 §4.1.2');
  });

  it('leaves the source as text when it names a spec the ledger does not know', () => {
    const [, label] = quoteSourceNode('OAuth 2.1 §4.1.2').children;
    assert.deepEqual(label, { type: 'text', value: 'OAuth 2.1 §4.1.2' });
  });
});

describe('placeOfFile', () => {
  const directory = join(tmpdir(), 'ledger-docs');

  it('tells a work, a plan and a case from the place of the file', () => {
    assert.deepEqual(placeOfFile(join(directory, 'work', 'index.md'), directory), { kind: 'work', work: 'work' });
    assert.deepEqual(placeOfFile(join(directory, 'work', 'plan', 'index.mdx'), directory), { kind: 'plan', work: 'work', plan: 'plan' });
    assert.deepEqual(placeOfFile(join(directory, 'work', 'plan', 'case.md'), directory), { kind: 'case', work: 'work', plan: 'plan', name: 'case' });
  });

  it('returns nothing for a page that is not a record', () => {
    assert.equal(placeOfFile(join(directory, 'index.mdx'), directory), undefined);
    assert.equal(placeOfFile(join(directory, 'work', 'notes.md'), directory), undefined);
    assert.equal(placeOfFile(join(directory, 'work', 'plan', 'deep', 'case.md'), directory), undefined);
    assert.equal(placeOfFile(join(tmpdir(), 'elsewhere', 'index.md'), directory), undefined);
  });
});

describe('planLinks and focusOf', () => {
  const work = {
    plans: [
      { name: 'merge-in-core', id: 'work/merge-in-core', title: '合わせる', focus: ['merge'], cases: [{ name: 'jarm', focus: ['merge', 'mode'] }] },
      { name: 'checks', id: 'work/checks', title: '確かめる', focus: ['merge', 'respond'], cases: [] },
    ],
  };

  it('links each box to the first plan, in the order to read them, that is about it', () => {
    assert.deepEqual(planLinks(work, '/ledger'), [
      { node: 'merge', href: '/ledger/work/merge-in-core/', title: '実装方針：合わせる' },
      { node: 'respond', href: '/ledger/work/checks/', title: '実装方針：確かめる' },
    ]);
    assert.deepEqual(planLinks(undefined, ''), []);
  });

  it('returns the boxes a plan or a case is about, and none for a work or another page', () => {
    assert.deepEqual(focusOf(work, { kind: 'plan', work: 'work', plan: 'checks' }), ['merge', 'respond']);
    assert.deepEqual(focusOf(work, { kind: 'case', work: 'work', plan: 'merge-in-core', name: 'jarm' }), ['merge', 'mode']);
    assert.deepEqual(focusOf(work, { kind: 'case', work: 'work', plan: 'merge-in-core', name: 'missing' }), []);
    assert.deepEqual(focusOf(work, { kind: 'work', work: 'work' }), []);
    assert.deepEqual(focusOf(work, undefined), []);
  });
});

describe('ledgerMarkdown', () => {
  const directory = mkdtempSync(join(tmpdir(), 'ledger-markdown-'));
  after(() => rmSync(directory, { recursive: true, force: true }));

  const BRIEF = ['## このページを読む目的', '', '流れを掴むページです。', '図で確かめてください。', '', '## 判断してほしいこと', '', '- 流れが合っているか。', ''];
  const pages = {
    'work/index.md': ['---', 'title: 対応', 'status: implemented', 'started: 2026-12-06', '---', ...BRIEF, '## 全体像', '', '```mermaid', DIAGRAM, '```', '', '## 実装方針', '', '1. [合わせる](./merge-in-core/)', ''],
    'work/merge-in-core/index.md': ['---', 'title: 合わせる', 'status: implemented', 'focus: [merge]', '---', ...BRIEF, '## いま見ているところ', '', '合わせるところです。', '', '## 実装', '', '```mermaid', 'flowchart LR', '  a["呼ぶ"] --> b["合わせる"]', '```', '', '## 検討事項', '', '1. [JARM](./jarm/)', ''],
    'work/merge-in-core/jarm.md': ['---', 'title: JARM', 'status: implemented', 'assessment: spec-defined', 'focus: [merge, mode]', '---', ...BRIEF, '## いま見ているところ', '', '決めるところです。', ''],
    'index.mdx': ['---', 'title: 読み方', '---', '## 台帳の形', '', '```mermaid', 'flowchart TD', '  work["対応"]', '```', ''],
  };
  for (const [path, lines] of Object.entries(pages)) {
    mkdirSync(dirname(join(directory, path)), { recursive: true });
    writeFileSync(join(directory, path), lines.join('\n'));
  }

  /** The HTML of a page of the ledger in the temporary directory, as the site's Markdown processor renders it. */
  async function render(path) {
    const body = pages[path].slice(pages[path].indexOf('---', 1) + 1).join('\n');
    const result = await markdownToHtml(body, { mdastPlugins: [ledgerMarkdown({ base: '/ledger/', directory })], fileURL: pathToFileURL(join(directory, path)) });
    return typeof result === 'string' ? result : result.html;
  }

  /** The sources of the diagrams of a page, read from the attribute the browser draws from. */
  function diagramsOf(html) {
    return [...html.matchAll(/<pre class="ledger-diagram" data-source="([^"]*)"/g)].map(([, source]) =>
      source.replaceAll('&quot;', '"').replaceAll('&#x22;', '"').replaceAll('&#34;', '"').replaceAll('&gt;', '>').replaceAll('&#x3E;', '>').replaceAll('&amp;', '&'),
    );
  }

  it('reads the tree the pages were written for', () => {
    const [work] = ledgerTree(directory);
    assert.deepEqual(work.plans.map(({ name, cases }) => [name, cases.map((record) => record.name)]), [['merge-in-core', ['jarm']]]);
  });

  it('frames the first two sections of a page, and joins their Japanese lines', async () => {
    const html = await render('work/index.md');
    const brief = /<section class="ledger-brief">([\s\S]*?)<\/section>/.exec(html)?.[1];
    assert.ok(brief, 'the page has the frame');
    assert.match(brief, /<h2[^>]*>このページを読む目的<\/h2>/);
    assert.match(brief, /<h2[^>]*>判断してほしいこと<\/h2>/);
    assert.ok(brief.includes('流れを掴むページです。図で確かめてください。'));
    assert.ok(!brief.includes('全体像'));
    assert.ok(html.indexOf('</section>') < html.indexOf('全体像'));
  });

  it('draws the diagram of a work with links from its boxes to the pages of its plans', async () => {
    const html = await render('work/index.md');
    const [diagram, ...others] = diagramsOf(html);
    assert.deepEqual(others, []);
    assert.ok(diagram.startsWith(DIAGRAM));
    assert.ok(diagram.includes('click merge href "/ledger/work/merge-in-core/" "実装方針：合わせる"'));
    assert.ok(!diagram.includes('class merge'));
    assert.ok(html.includes('この対応が変えた部分'));
    assert.ok(html.includes('箱を選ぶと、その部分の実装方針のページへ移ります。'));
    assert.ok(!html.includes('このページが扱う部分'));
  });

  it("puts the diagram of the work under the plan's heading, with the boxes of the plan coloured", async () => {
    const html = await render('work/merge-in-core/index.md');
    const [overview, own] = diagramsOf(html);
    assert.ok(overview.startsWith(DIAGRAM));
    assert.ok(overview.includes('class merge focus;'));
    assert.ok(overview.includes('click merge href "/ledger/work/merge-in-core/"'));
    assert.ok(own.startsWith('flowchart LR'));
    assert.ok(!own.includes('click'));
    assert.ok(html.indexOf('いま見ているところ') < html.indexOf('data-source'));
    assert.ok(html.indexOf('data-source') < html.indexOf('合わせるところです。'));
    assert.ok(html.includes('このページが扱う部分'));
  });

  it('colours the boxes of a case on the same diagram', async () => {
    const html = await render('work/merge-in-core/jarm.md');
    const [overview, ...others] = diagramsOf(html);
    assert.deepEqual(others, []);
    assert.ok(overview.includes('class merge,mode focus;'));
  });

  it('links the last line of a quotation of a spec to the original, and leaves other quotations alone', async () => {
    const markdown = ['> The server MUST', '> deny the request.', '>', '> — OIDC Core 1.0 §6.3.3', '', '> この形でよい。', ''].join('\n');
    const result = await markdownToHtml(markdown, { mdastPlugins: [ledgerMarkdown({ base: '/ledger/', directory })] });
    const html = typeof result === 'string' ? result : result.html;
    const [quote, words] = html.split('</blockquote>');
    assert.match(quote, /<blockquote class="ledger-quote">/);
    assert.match(quote, /<p>The server MUST\ndeny the request.<\/p>/);
    assert.match(quote, /<p class="ledger-quote-source">— <a href="https:\/\/openid\.net\/specs\/openid-connect-core-1_0\.html#rfc\.section\.6\.3\.3"[^>]*>OIDC Core 1\.0 §6\.3\.3<\/a><\/p>/);
    assert.match(words, /<blockquote>\s*<p>この形でよい。<\/p>/);
  });

  it('draws the diagrams of a page that is not a record, without a frame or a focus', async () => {
    const html = await render('index.mdx');
    const [diagram] = diagramsOf(html);
    assert.ok(diagram.startsWith('flowchart TD'));
    assert.ok(!diagram.includes('class work'));
    assert.ok(!html.includes('ledger-brief'));
  });
});
