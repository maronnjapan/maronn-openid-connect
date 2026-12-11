import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import {
  codeBlocksOf,
  diagramNodes,
  fencedLines,
  frontMatterList,
  frontMatterValue,
  headingsOf,
  inReadingOrder,
  ledgerTree,
  linkedPages,
  linkedUnder,
  overviewOf,
  sectionOf,
  splitRecord,
  treeOf,
  waitingOf,
} from '../tree.mjs';

const DIAGRAM = ['flowchart TD', '  request["リクエストを受ける"]', '  merge["パラメータを合わせる"]:::changed', '  request --> merge'].join('\n');

const WORK_BODY = [
  '## このページを読む目的',
  '',
  '全体を掴む。',
  '',
  '## 全体像',
  '',
  '```mermaid',
  DIAGRAM,
  '```',
  '',
  '## 実装方針',
  '',
  '1. [後から読む方針](./zeta/)：後。',
  '2. [先に書いた方針](./alpha/)：先。',
  '',
].join('\n');

const PLAN_BODY = ['## 検討事項', '', '1. [値](./nonce-value/)', '2. [再利用](./nonce-reuse/)', ''].join('\n');

/** The records of one work with two plans, written in an order other than the order to read them. */
const RECORDS = [
  { id: 'dpop-nonce/alpha', title: '先に書いた方針', status: 'implemented', focus: ['request'], body: '## 検討事項\n\nケースはありません。\n' },
  { id: 'dpop-nonce/zeta/nonce-reuse', title: '再利用', status: 'proposed', assessment: 'needs-choice', focus: ['merge'] },
  { id: 'dpop-nonce/zeta/nonce-value', title: '値', status: 'implemented', assessment: 'spec-defined', agreed: true, focus: ['merge'] },
  { id: 'dpop-nonce/zeta', title: '後から読む方針', status: 'implemented', focus: ['merge'], body: PLAN_BODY },
  { id: 'dpop-nonce', title: 'DPoP の nonce', description: 'nonce を使う。', status: 'implemented', started: '2026-12-06', body: WORK_BODY },
  { id: 'older-work', title: '前の対応', status: 'implemented', started: '2026-11-01', body: '' },
];

describe('splitRecord', () => {
  it('splits the front matter from the body and tells the line the body starts on', () => {
    assert.deepEqual(splitRecord('---\ntitle: a\n---\n\n## 見出し\n'), { yaml: 'title: a', body: '\n## 見出し\n', bodyLine: 4 });
  });

  it('returns nothing for a file without front matter', () => {
    assert.equal(splitRecord('## 見出し\n'), undefined);
  });
});

describe('frontMatterValue', () => {
  it('reads a value written on one line, without its quotes', () => {
    const source = '---\ntitle: "a: b"\ndescription: \'it\'\'s\'\nstatus: proposed\n---\nstatus: body\n';
    assert.equal(frontMatterValue(source, 'title'), 'a: b');
    assert.equal(frontMatterValue(source, 'description'), "it's");
    assert.equal(frontMatterValue(source, 'status'), 'proposed');
  });

  it('returns nothing for a field the front matter does not have', () => {
    assert.equal(frontMatterValue('---\ntitle: a\n---\nstarted: 2026-12-06\n', 'started'), undefined);
  });
});

describe('frontMatterList', () => {
  it('reads a list written on one line', () => {
    assert.deepEqual(frontMatterList('---\nfocus: [merge, "mode", \'respond\']\n---\n', 'focus'), ['merge', 'mode', 'respond']);
    assert.deepEqual(frontMatterList('---\nfocus: []\n---\n', 'focus'), []);
  });

  it('returns nothing when the field is missing or is not a one-line list', () => {
    assert.equal(frontMatterList('---\ntitle: a\n---\n', 'focus'), undefined);
    assert.equal(frontMatterList('---\nfocus: merge\n---\n', 'focus'), undefined);
  });
});

describe('headingsOf and sectionOf', () => {
  const body = ['## 実装', '', '```md', '## コードの中', '```', '', '## 検討事項', '', '本文'].join('\n');

  it('does not take a line inside a code block for a heading', () => {
    assert.deepEqual(headingsOf(body), [{ text: '実装', at: 0 }, { text: '検討事項', at: 6 }]);
    assert.deepEqual(fencedLines(body.split('\n')), [false, false, true, true, true, false, false, false, false]);
  });

  it('returns the lines under a heading up to the next heading', () => {
    assert.deepEqual(sectionOf(body, '実装'), { at: 0, end: 6, lines: ['', '```md', '## コードの中', '```', ''] });
    assert.deepEqual(sectionOf(body, '検討事項').lines, ['', '本文']);
    assert.equal(sectionOf(body, '合意'), undefined);
  });
});

describe('codeBlocksOf', () => {
  it('returns each code block with the words on its opening fence', () => {
    const lines = ['```ts title="packages/core/src/a.ts"', 'const a = 1;', '```', '', '~~~mermaid', 'flowchart TD', '~~~'];
    assert.deepEqual(codeBlocksOf(lines), [
      { info: 'ts title="packages/core/src/a.ts"', code: 'const a = 1;', at: 0 },
      { info: 'mermaid', code: 'flowchart TD', at: 4 },
    ]);
  });

  it('keeps a shorter fence inside a longer one as code', () => {
    const lines = ['````md', '```ts', 'const a = 1;', '```', '````'];
    assert.deepEqual(codeBlocksOf(lines), [{ info: 'md', code: '```ts\nconst a = 1;\n```', at: 0 }]);
  });
});

describe('linkedPages', () => {
  it('returns the pages next to this one that the text links, in the order they appear', () => {
    const text = '[b](./beta/) と [a](alpha/ "題") と、もう一度 [b](./beta/#経緯)。';
    assert.deepEqual(linkedPages(text), ['beta', 'alpha']);
  });

  it('leaves out links to other places', () => {
    const text = '[上](../other/) [外](https://example.com/) [節](#実装) [深い](./a/b/) [ファイル](./a.md)';
    assert.deepEqual(linkedPages(text), []);
  });
});

describe('overviewOf', () => {
  it('returns the first Mermaid diagram under the overview heading', () => {
    assert.equal(overviewOf(`---\ntitle: a\n---\n${WORK_BODY}`), DIAGRAM);
    assert.equal(overviewOf(WORK_BODY), DIAGRAM);
  });

  it('returns nothing when the heading or the diagram is missing', () => {
    assert.equal(overviewOf('## 全体像\n\n図はまだない。\n'), undefined);
    assert.equal(overviewOf('## 背景\n\n```mermaid\nflowchart TD\n```\n'), undefined);
  });
});

describe('diagramNodes', () => {
  it('returns the ids of the boxes a flowchart declares with a shape', () => {
    const source = [
      'flowchart TD',
      '  request["受ける [form_post]"]',
      '  used{"使用済みか"}',
      '  done(["終わり"]):::changed',
      '  request --> used -->|はい| done',
      '  classDef changed stroke:#d97706;',
      '  class request focus;',
      '  click request href "/a/" "題"',
      '  %% note[コメント]',
    ].join('\n');
    assert.deepEqual([...diagramNodes(source)], ['request', 'used', 'done']);
  });
});

describe('waitingOf', () => {
  it('tells what a record waits for', () => {
    assert.equal(waitingOf({ status: 'discussing' }, 'work'), 'agreement');
    assert.equal(waitingOf({ status: 'proposed', assessment: 'needs-choice' }, 'case'), 'agreement');
    assert.equal(waitingOf({ status: 'proposed', assessment: 'spec-defined' }, 'case'), 'building');
    assert.equal(waitingOf({ status: 'proposed' }, 'plan'), 'building');
    assert.equal(waitingOf({ status: 'agreed', agreed: true }, 'case'), 'building');
    assert.equal(waitingOf({ status: 'implemented', agreed: false }, 'plan'), 'confirmation');
    assert.equal(waitingOf({ status: 'implemented', agreed: true }, 'plan'), undefined);
  });
});

describe('inReadingOrder and linkedUnder', () => {
  it('puts the linked names in the order they were linked, then the others by name', () => {
    assert.deepEqual(inReadingOrder(['alpha', 'beta', 'gamma', 'zeta'], ['zeta', 'beta']), ['zeta', 'beta', 'alpha', 'gamma']);
  });

  it('reads the links under one heading only', () => {
    assert.deepEqual(linkedUnder(WORK_BODY, '実装方針'), ['zeta', 'alpha']);
    assert.deepEqual(linkedUnder(WORK_BODY, '全体像'), []);
    assert.deepEqual(linkedUnder(WORK_BODY, '経緯'), []);
  });
});

describe('treeOf', () => {
  const [work, older] = treeOf(RECORDS);

  it('puts the work started last first', () => {
    assert.deepEqual([work.name, older.name], ['dpop-nonce', 'older-work']);
    assert.equal(work.title, 'DPoP の nonce');
    assert.equal(work.description, 'nonce を使う。');
    assert.equal(work.overview, DIAGRAM);
    assert.equal(older.overview, undefined);
    assert.deepEqual(older.plans, []);
  });

  it('puts the plans in the order the work links them, and the cases in the order their plan links them', () => {
    assert.deepEqual(work.plans.map(({ name }) => name), ['zeta', 'alpha']);
    assert.deepEqual(work.plans[0].cases.map(({ name }) => name), ['nonce-value', 'nonce-reuse']);
    assert.deepEqual(work.plans[1].cases, []);
  });

  it('keeps what each page needs to show where it is and what it waits for', () => {
    const [plan] = work.plans;
    assert.deepEqual({ id: plan.id, title: plan.title, status: plan.status, agreed: plan.agreed, focus: plan.focus }, {
      id: 'dpop-nonce/zeta',
      title: '後から読む方針',
      status: 'implemented',
      agreed: false,
      focus: ['merge'],
    });
    assert.deepEqual(plan.cases[0], {
      name: 'nonce-value',
      id: 'dpop-nonce/zeta/nonce-value',
      title: '値',
      description: undefined,
      status: 'implemented',
      assessment: 'spec-defined',
      agreed: true,
      focus: ['merge'],
    });
  });

  it('leaves out a plan without its work and a case without its plan', () => {
    const tree = treeOf([{ id: 'lost/plan', status: 'proposed' }, { id: 'work', status: 'proposed' }, { id: 'work/missing/case', status: 'proposed' }]);
    assert.deepEqual(tree.map(({ name, plans }) => [name, plans.length]), [['work', 0]]);
  });

  it('names a record after its place when it has no title', () => {
    const [untitled] = treeOf([{ id: 'work', status: 'proposed' }, { id: 'work/plan', status: 'proposed' }, { id: 'work/plan/case', status: 'proposed' }]);
    assert.deepEqual([untitled.title, untitled.plans[0].title, untitled.plans[0].cases[0].title], ['work', 'plan', 'case']);
    assert.deepEqual(untitled.plans[0].focus, []);
  });
});

describe('ledgerTree', () => {
  const directory = mkdtempSync(join(tmpdir(), 'ledger-tree-'));
  after(() => rmSync(directory, { recursive: true, force: true }));

  const write = (path, lines) => {
    mkdirSync(dirname(join(directory, path)), { recursive: true });
    writeFileSync(join(directory, path), lines.join('\n'));
  };
  write('dpop-nonce/index.md', ['---', 'title: DPoP の nonce', 'description: nonce を使う。', 'status: implemented', 'started: 2026-12-06', '---', WORK_BODY]);
  write('dpop-nonce/alpha/index.md', ['---', 'title: 先に書いた方針', 'status: implemented', 'focus: [request]', '---', '## 検討事項', '']);
  write('dpop-nonce/zeta/index.md', ['---', 'title: 後から読む方針', 'status: implemented', 'focus: [merge]', 'agreed: { on: 2026-12-06 }', '---', PLAN_BODY]);
  write('dpop-nonce/zeta/nonce-reuse.md', ['---', 'title: 再利用', 'status: proposed', 'assessment: needs-choice', 'focus: [merge]', '---', '']);
  write('dpop-nonce/zeta/nonce-value.md', ['---', 'title: 値', 'status: implemented', 'assessment: spec-defined', 'focus: [merge]', '---', '']);
  write('dpop-nonce/notes.md', ['---', 'title: 置き場所が違う', '---', '']);
  write('no-index/plan/index.md', ['---', 'title: 対応のページが無い', '---', '']);
  write('index.mdx', ['---', 'title: 読み方', '---', '']);

  it('reads the works, plans and cases from their places in the directory', () => {
    const tree = ledgerTree(directory);
    assert.deepEqual(tree.map(({ name }) => name), ['dpop-nonce']);
    const [work] = tree;
    assert.equal(work.overview, DIAGRAM);
    assert.deepEqual(work.plans.map(({ name, agreed, focus }) => ({ name, agreed, focus })), [
      { name: 'zeta', agreed: true, focus: ['merge'] },
      { name: 'alpha', agreed: false, focus: ['request'] },
    ]);
    assert.deepEqual(work.plans[0].cases.map(({ id, assessment }) => [id, assessment]), [
      ['dpop-nonce/zeta/nonce-value', 'spec-defined'],
      ['dpop-nonce/zeta/nonce-reuse', 'needs-choice'],
    ]);
  });

  it('returns no work for a directory that does not exist', () => {
    assert.deepEqual(ledgerTree(join(directory, 'missing')), []);
  });
});
