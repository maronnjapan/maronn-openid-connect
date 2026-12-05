import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { appendToSection, markAgreed, markBuilt, markConfirmed, markObjected, newRecord, parseArguments, run, today } from './ledger.mjs';
import { LEDGER_ROOT, lintLedger } from './lint-ledger.mjs';

const CHOICE = newRecord({ title: '認可コードが 2 回使われたとき', assessment: 'needs-choice', specs: ['RFC 6749 §4.1.2'] });
const SPEC_DEFINED = newRecord({ title: 'nonce の値を作るとき', assessment: 'spec-defined', specs: ['RFC 9449 §8'] });

/** The front matter of a record as lines. */
function frontMatter(source) {
  return source.split('---')[1].trim().split('\n');
}

/** The section of a record under a heading, without the heading. */
function section(source, heading) {
  const start = source.indexOf(`## ${heading}`);
  const end = source.indexOf('\n## ', start + 1);
  return source.slice(start + heading.length + 4, end < 0 ? undefined : end).trim();
}

/** A record built and implemented without an agreement, as ledger:built leaves a spec-defined case. */
const BUILT = markBuilt(SPEC_DEFINED);

describe('newRecord', () => {
  it('writes every heading, and 比べた案 only for a case that needs a choice', () => {
    const headings = (source) => source.split('\n').filter((line) => line.startsWith('## '));
    assert.deepEqual(headings(CHOICE), ['## したこと', '## 根拠', '## 比べた案', '## 確かめ方', '## 合意', '## 経緯']);
    assert.deepEqual(headings(SPEC_DEFINED), ['## したこと', '## 根拠', '## 確かめ方', '## 合意', '## 経緯']);
  });

  it('starts proposed, with a quotation to fill for every spec', () => {
    const source = newRecord({ title: 'x', assessment: 'spec-defined', specs: ['RFC 9449 §8', 'RFC 9449 §9'] });
    assert.ok(frontMatter(source).includes('status: proposed'));
    assert.match(source, /> — RFC 9449 §8\n/);
    assert.match(source, /> — RFC 9449 §9\n/);
  });

  it('leaves TODOs that lint-ledger reports until they are written', () => {
    const context = { fileText: () => undefined, specText: () => undefined, conformanceText: '', sidebarText: "directory: 'ledger/token'" };
    const rules = lintLedger([{ path: `${LEDGER_ROOT}/token/x.md`, source: CHOICE }], context).map(({ rule }) => rule);
    assert.ok(rules.includes('todo'));
  });

  it('requires a title, an assessment and a spec', () => {
    assert.throws(() => newRecord({ assessment: 'spec-defined', specs: ['RFC 1 §1'] }), /--title/);
    assert.throws(() => newRecord({ title: 'x', assessment: 'obvious', specs: ['RFC 1 §1'] }), /--assessment/);
    assert.throws(() => newRecord({ title: 'x', assessment: 'spec-defined', specs: [] }), /--spec/);
  });
});

describe('markBuilt', () => {
  it('builds a spec-defined case before anyone agrees, leaving it unconfirmed', () => {
    assert.ok(frontMatter(BUILT).includes('status: implemented'));
    assert.ok(!BUILT.includes('agreed:'));
  });

  it('refuses to build a case that needs a choice before it is agreed', () => {
    assert.throws(() => markBuilt(CHOICE), /needs a choice is built only once agreed/);
  });

  it('builds an agreed case, keeping its agreement', () => {
    const agreed = markAgreed(CHOICE, { how: 'individual', where: 'chat', chose: '案 A', said: '案 A でよい', on: '2026-12-06' });
    const built = markBuilt(agreed);
    assert.ok(frontMatter(built).includes('status: implemented'));
    assert.ok(frontMatter(built).includes('agreed: { on: 2026-12-06, how: individual, where: chat, timing: before, chose: 案 A }'));
  });
});

describe('markAgreed', () => {
  it('records the option chosen and what the person said, and drops the not-yet line', () => {
    const agreed = markAgreed(CHOICE, { how: 'individual', where: 'chat', chose: '案 A', said: '案 A でよい。', on: '2026-12-06' });
    assert.ok(frontMatter(agreed).includes('status: agreed'));
    assert.equal(section(agreed, '合意'), '- 2026-12-06：会話で個別に「案 A」で合意した。案 A でよい。');
  });

  it('marks an agreement made after building implemented, with timing after', () => {
    const agreed = markAgreed(CHOICE, { how: 'bulk', where: 'board', chose: '案 B', said: 'まとめて', built: true, on: '2026-12-06' });
    assert.ok(frontMatter(agreed).includes('status: implemented'));
    assert.ok(frontMatter(agreed).includes('agreed: { on: 2026-12-06, how: bulk, where: board, timing: after, chose: 案 B }'));
    assert.match(section(agreed, '合意'), /実装の後に、合意ボードでまとめて「案 B」で合意した/);
  });

  it('requires the option chosen, the way, the place and what the person said', () => {
    const base = { how: 'individual', where: 'chat', chose: '案 A', said: 'よい' };
    assert.throws(() => markAgreed(CHOICE, { ...base, chose: undefined }), /--chose/);
    assert.throws(() => markAgreed(CHOICE, { ...base, how: '個別' }), /--how/);
    assert.throws(() => markAgreed(CHOICE, { ...base, where: 'slack' }), /--where/);
    assert.throws(() => markAgreed(CHOICE, { ...base, said: ' ' }), /--said/);
    assert.throws(() => markAgreed(CHOICE, { ...base, on: '12/6' }), /--on/);
  });

  it('refuses a record that is not waiting for agreement', () => {
    assert.throws(() => markAgreed(BUILT, { how: 'individual', where: 'chat', said: 'よい' }), /not waiting for agreement/);
  });
});

describe('markConfirmed', () => {
  it('confirms a record built before anyone agreed, with timing after', () => {
    const confirmed = markConfirmed(BUILT, { how: 'bulk', where: 'chat', said: '確認待ちを全部見た', on: '2026-12-08' });
    assert.ok(frontMatter(confirmed).includes('agreed: { on: 2026-12-08, how: bulk, where: chat, timing: after }'));
    assert.equal(section(confirmed, '合意'), '- 2026-12-08：実装の後に、会話でまとめて確認した。確認待ちを全部見た');
  });

  it('refuses a record already confirmed or not built', () => {
    const confirmed = markConfirmed(BUILT, { how: 'bulk', where: 'chat', said: 'よい' });
    assert.throws(() => markConfirmed(confirmed, { how: 'bulk', where: 'chat', said: 'よい' }), /nobody has confirmed/);
    assert.throws(() => markConfirmed(SPEC_DEFINED, { how: 'bulk', where: 'chat', said: 'よい' }), /nobody has confirmed/);
  });
});

describe('markObjected', () => {
  it('sends a confirmed record back to discussing, dropping its agreement and keeping the history', () => {
    const confirmed = markConfirmed(BUILT, { how: 'individual', where: 'chat', said: 'よい', on: '2026-12-08' });
    const objected = markObjected(confirmed, { said: '乱数の長さが足りない', on: '2026-12-09' });
    assert.ok(frontMatter(objected).includes('status: discussing'));
    assert.ok(!objected.includes('agreed:'));
    assert.deepEqual(section(objected, '合意').split('\n'), ['- 2026-12-08：実装の後に、会話で個別に確認した。よい', '- 2026-12-09：気になる点が返された。乱数の長さが足りない']);
  });

  it('requires what the person said', () => {
    assert.throws(() => markObjected(BUILT, {}), /--said/);
  });
});

describe('appendToSection', () => {
  it('adds a paragraph line after prose with a blank line, and keeps the next section', () => {
    const body = '## 合意\n\n経緯の説明。\n\n## 経緯\n\n- 足した。\n';
    assert.equal(appendToSection(body, '合意', '- 2026-12-06：合意した。'), '## 合意\n\n経緯の説明。\n\n- 2026-12-06：合意した。\n\n## 経緯\n\n- 足した。\n');
  });
});

describe('parseArguments', () => {
  it('reads repeated specs, flags and values', () => {
    const { options, positional } = parseArguments(['token/x', '--spec', 'RFC 1 §1', '--spec', 'RFC 2 §2', '--built', '--how', 'bulk']);
    assert.deepEqual(positional, ['token/x']);
    assert.deepEqual(options, { spec: ['RFC 1 §1', 'RFC 2 §2'], built: true, how: 'bulk' });
    assert.throws(() => parseArguments(['--said']), /needs a value/);
  });
});

describe('today', () => {
  it('is the date in Japan', () => {
    assert.equal(today(new Date('2026-12-05T16:00:00Z')), '2026-12-06');
  });
});

describe('run', () => {
  const root = mkdtempSync(join(tmpdir(), 'ledger-'));
  mkdirSync(join(root, 'docs/library-document'), { recursive: true });
  writeFileSync(join(root, 'docs/library-document/astro.config.mjs'), "{ autogenerate: { directory: 'ledger/token' } }");
  after(() => rmSync(root, { recursive: true, force: true }));

  it('writes a new record and says when its area is not in the sidebar', () => {
    const said = run('new', ['dpop/nonce-value', '--title', 'nonce の値を作るとき', '--assessment', 'spec-defined', '--spec', 'RFC 9449 §8'], root);
    assert.match(said[0], /Wrote docs\/library-document\/src\/content\/docs\/ledger\/dpop\/nonce-value\.md/);
    assert.match(said[1], /directory: 'ledger\/dpop'/);
    assert.throws(() => run('new', ['dpop/nonce-value', '--title', 'x', '--assessment', 'spec-defined', '--spec', 'RFC 1 §1'], root), /exists already/);
  });

  it('builds and then confirms every unconfirmed record at once', () => {
    run('built', ['dpop/nonce-value'], root);
    assert.deepEqual(run('confirm', ['--unconfirmed', '--how', 'bulk', '--where', 'chat', '--said', '全部見た', '--on', '2026-12-08'], root), ['Updated docs/library-document/src/content/docs/ledger/dpop/nonce-value.md.']);
    assert.match(readFileSync(join(root, LEDGER_ROOT, 'dpop/nonce-value.md'), 'utf8'), /timing: after/);
    assert.throws(() => run('confirm', ['--unconfirmed', '--how', 'bulk', '--where', 'chat', '--said', 'x'], root), /No record waits/);
  });

  it('refuses an unknown command or record', () => {
    assert.throws(() => run('approve', ['dpop/nonce-value'], root), /one of new, built, agree, confirm, object/);
    assert.throws(() => run('object', ['dpop/none', '--said', 'x'], root), /No record dpop\/none/);
  });
});
