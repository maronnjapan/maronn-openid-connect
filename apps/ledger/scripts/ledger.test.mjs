import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { appendToSection, linkCase, linkPlan, markAgreed, markBuilt, markConfirmed, markObjected, newCase, newPlan, newWork, parseArguments, run, standing, today } from './ledger.mjs';
import { HEADINGS, LEDGER_ROOT, lintLedger } from './lint-ledger.mjs';

const WORK = newWork({ title: '使用済みの認可コードを拒否する', started: '2026-12-06' });
const PLAN = newPlan({ title: '使用済みの認可コードを core で拒否する' });
const CHOICE = newCase({ title: '認可コードが 2 回使われたとき', assessment: 'needs-choice', specs: ['RFC 6749 §4.1.2'] });
const SPEC_DEFINED = newCase({ title: 'nonce の値を作るとき', assessment: 'spec-defined', specs: ['RFC 9449 §8'] });
const NO_CONTEXT = { fileText: () => undefined, specText: () => undefined, conformanceText: '' };

/** The front matter of a record as lines. */
function frontMatter(source) {
  return source.split('---')[1].trim().split('\n');
}

/** The level-2 headings of a record. */
function headings(source) {
  return source.split('\n').filter((line) => line.startsWith('## ')).map((line) => line.slice(3));
}

/** The section of a record under a heading, without the heading. */
function section(source, heading) {
  const start = source.indexOf(`## ${heading}`);
  const end = source.indexOf('\n## ', start + 1);
  return source.slice(start + heading.length + 4, end < 0 ? undefined : end).trim();
}

/** A case built and implemented without an agreement, as ledger:built leaves a spec-defined case. */
const BUILT = markBuilt(SPEC_DEFINED);

describe('newWork', () => {
  it('writes the headings of a work: first why to read it and what to judge, then the diagram, what, why and the plans', () => {
    assert.deepEqual(headings(WORK), HEADINGS.work);
    assert.deepEqual(headings(WORK).slice(0, 2), ['このページを読む目的', '判断してほしいこと']);
  });

  it('starts proposed on the day given, with a diagram to draw, and says nobody has confirmed it yet', () => {
    assert.ok(frontMatter(WORK).includes('status: proposed'));
    assert.ok(frontMatter(WORK).includes('started: 2026-12-06'));
    assert.match(section(WORK, '全体像'), /```mermaid\nflowchart TD\n/);
    assert.match(section(WORK, '合意'), /^人の確認はまだです/);
  });

  it('leaves TODOs that lint-ledger reports until they are written', () => {
    const rules = lintLedger([{ path: `${LEDGER_ROOT}/code-reuse/index.md`, source: WORK }], NO_CONTEXT).map(({ rule }) => rule);
    assert.deepEqual(rules, ['todo', 'no-plan']);
  });

  it('requires a title and the day it started', () => {
    assert.throws(() => newWork({ started: '2026-12-06' }), /--title/);
    assert.throws(() => newWork({ title: 'x', started: '12/6' }), /--on/);
  });
});

describe('newPlan', () => {
  it('writes the headings of a plan: why to read it, what to judge, where it is in the diagram, the implementation and its cases', () => {
    assert.deepEqual(headings(PLAN), HEADINGS.plan);
  });

  it('starts proposed, with the nodes it deals with and a code block to fill', () => {
    assert.ok(frontMatter(PLAN).includes('status: proposed'));
    assert.ok(frontMatter(PLAN).includes('focus: [TODO]'));
    assert.match(section(PLAN, '実装'), /```ts title="TODO: /);
  });

  it('leaves TODOs that lint-ledger reports until they are written', () => {
    const records = [{ path: `${LEDGER_ROOT}/code-reuse/index.md`, source: WORK }, { path: `${LEDGER_ROOT}/code-reuse/reject-reuse/index.md`, source: PLAN }];
    const rules = lintLedger(records, NO_CONTEXT).filter(({ path }) => path.endsWith('reject-reuse/index.md')).map(({ rule }) => rule);
    assert.deepEqual(rules, ['todo', 'focus']);
  });

  it('requires a title', () => {
    assert.throws(() => newPlan({}), /--title/);
  });
});

describe('newCase', () => {
  it('writes every heading, and 比べた案 only for a case that needs a choice', () => {
    assert.deepEqual(headings(CHOICE), HEADINGS.case);
    assert.deepEqual(headings(SPEC_DEFINED), HEADINGS.case.filter((heading) => heading !== '比べた案'));
  });

  it('starts proposed, with a quotation to fill for every spec, between why it is quoted and what it decides', () => {
    const source = newCase({ title: 'x', assessment: 'spec-defined', specs: ['RFC 9449 §8', 'RFC 9449 §9'] });
    assert.ok(frontMatter(source).includes('status: proposed'));
    assert.ok(frontMatter(source).includes('focus: [TODO]'));
    assert.match(source, /\*\*なぜこの条文を引くか\*\*：.*RFC 9449 §8.*\n\n> .*\n>\n> — RFC 9449 §8\n\n\*\*この条文から決まること\*\*：/);
    assert.match(source, /> — RFC 9449 §9\n\n\*\*この条文から決まること\*\*：/);
  });

  it('leaves TODOs that lint-ledger reports until they are written, and nothing else in the rationale', () => {
    const rules = lintLedger([{ path: `${LEDGER_ROOT}/code-reuse/reject-reuse/x.md`, source: CHOICE }], NO_CONTEXT).map(({ rule }) => rule);
    assert.ok(rules.includes('todo'));
    assert.ok(!rules.includes('rationale-lead') && !rules.includes('quote-unexplained') && !rules.includes('headings'));
  });

  it('requires a title, an assessment and a spec', () => {
    assert.throws(() => newCase({ assessment: 'spec-defined', specs: ['RFC 1 §1'] }), /--title/);
    assert.throws(() => newCase({ title: 'x', assessment: 'obvious', specs: ['RFC 1 §1'] }), /--assessment/);
    assert.throws(() => newCase({ title: 'x', assessment: 'spec-defined', specs: [] }), /--spec/);
  });
});

describe('linkPlan and linkCase', () => {
  it('adds an item to ## 実装方針 of the work that links the plan and asks what it decides', () => {
    const linked = linkPlan(WORK, { name: 'reject-reuse', title: '使用済みの認可コードを core で拒否する' });
    assert.equal(section(linked, '実装方針').split('\n').at(-1), '- TODO: [使用済みの認可コードを core で拒否する](./reject-reuse/) が何を決めるページか、前のページの何を受けて始まるかを書く。');
    assert.deepEqual(frontMatter(linked), frontMatter(WORK));
  });

  it('adds the items of further plans to the same list, in the order they were added', () => {
    const linked = linkPlan(linkPlan(WORK, { name: 'a', title: 'A' }), { name: 'b', title: 'B' });
    assert.deepEqual(section(linked, '実装方針').split('\n').slice(-2).map((line) => /\]\((.+?)\)/.exec(line)[1]), ['./a/', './b/']);
  });

  it('adds an item to ## 検討事項 of the plan that links the case and asks where it came up, past the code of the plan', () => {
    const linked = linkCase(PLAN, { name: 'code-used-twice', title: '認可コードが 2 回使われたとき' });
    assert.equal(section(linked, '検討事項').split('\n').at(-1), '- TODO: [認可コードが 2 回使われたとき](./code-used-twice/) が、実装のどの部分から出てきた検討で、どう決めたかを書く。');
    assert.deepEqual(headings(linked), HEADINGS.plan);
  });
});

describe('markBuilt', () => {
  it('builds a spec-defined case before anyone agrees, leaving it unconfirmed', () => {
    assert.ok(frontMatter(BUILT).includes('status: implemented'));
    assert.ok(!BUILT.includes('agreed:'));
  });

  it('builds a work or a plan before anyone agrees, leaving it unconfirmed', () => {
    for (const [source, kind] of [[WORK, 'work'], [PLAN, 'plan']]) {
      const built = markBuilt(source, kind);
      assert.ok(frontMatter(built).includes('status: implemented'));
      assert.ok(!built.includes('agreed:'));
    }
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

  it('refuses a record that is implemented already', () => {
    assert.throws(() => markBuilt(BUILT), /implemented already/);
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

  it('records a plan a person agreed to before the work was built, with no option to choose', () => {
    const agreed = markAgreed(WORK, { how: 'individual', where: 'chat', said: 'この計画でよい', on: '2026-12-06' });
    assert.ok(frontMatter(agreed).includes('agreed: { on: 2026-12-06, how: individual, where: chat, timing: before }'));
    assert.equal(section(agreed, '合意'), '- 2026-12-06：会話で個別に合意した。この計画でよい');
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

  it('confirms a plan a person read after it was built, keeping the code of the plan', () => {
    const confirmed = markConfirmed(markBuilt(PLAN, 'plan'), { how: 'individual', where: 'chat', said: 'コードを読んだ。よい', on: '2026-12-08' });
    assert.equal(section(confirmed, '合意'), '- 2026-12-08：実装の後に、会話で個別に確認した。コードを読んだ。よい');
    assert.equal(section(confirmed, '実装'), section(PLAN, '実装'));
  });

  it('confirms a work a person read after it was built', () => {
    const confirmed = markConfirmed(markBuilt(WORK, 'work'), { how: 'individual', where: 'chat', said: '計画を読んだ。よい', on: '2026-12-08' });
    assert.equal(section(confirmed, '合意'), '- 2026-12-08：実装の後に、会話で個別に確認した。計画を読んだ。よい');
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

  it('sends a work back to discussing when a person asks about a part of its plan, and builds it again once answered', () => {
    const objected = markObjected(markBuilt(WORK, 'work'), { said: '計画の 2：なぜ定数を関数の中へ移したのか', on: '2026-12-09' });
    assert.ok(frontMatter(objected).includes('status: discussing'));
    assert.equal(section(objected, '合意'), '- 2026-12-09：気になる点が返された。計画の 2：なぜ定数を関数の中へ移したのか');
    assert.ok(frontMatter(markBuilt(objected, 'work')).includes('status: implemented'));
  });

  it('requires what the person said', () => {
    assert.throws(() => markObjected(BUILT, {}), /--said/);
  });
});

describe('appendToSection', () => {
  it('reads a heading inside a code block as code, not as the end of the section', () => {
    const body = '## 実装\n\n```md title="a.md"\n## 見出し\n```\n\n## 検討事項\n\nありません。\n';
    assert.equal(appendToSection(body, '実装', '- 足した。'), '## 実装\n\n```md title="a.md"\n## 見出し\n```\n\n- 足した。\n\n## 検討事項\n\nありません。\n');
    assert.throws(() => appendToSection(body, '見出し', '- 足した。'), /no ## 見出し/);
  });


  it('adds a paragraph line after prose with a blank line, and keeps the next section', () => {
    const body = '## 合意\n\n経緯の説明。\n\n## 経緯\n\n- 足した。\n';
    assert.equal(appendToSection(body, '合意', '- 2026-12-06：合意した。'), '## 合意\n\n経緯の説明。\n\n- 2026-12-06：合意した。\n\n## 経緯\n\n- 足した。\n');
  });
});

describe('standing', () => {
  it('says what a record waits for', () => {
    assert.deepEqual(standing({ status: 'proposed' }, 'work'), { text: 'planned, not built yet', waits: 'building' });
    assert.deepEqual(standing({ status: 'proposed' }, 'plan'), { text: 'planned, not built yet', waits: 'building' });
    assert.deepEqual(standing({ status: 'proposed', assessment: 'needs-choice' }, 'case'), { text: 'proposed, waits for agreement', waits: 'agreement' });
    assert.deepEqual(standing({ status: 'proposed', assessment: 'spec-defined' }, 'case'), { text: 'proposed, not built yet', waits: 'building' });
    assert.deepEqual(standing({ status: 'discussing' }, 'work'), { text: 'discussing, a concern waits for an answer', waits: 'agreement' });
    assert.deepEqual(standing({ status: 'implemented' }, 'work'), { text: 'implemented, waits for confirmation', waits: 'confirmation' });
  });

  it('says how a settled record was agreed or confirmed', () => {
    const agreed = { on: '2026-12-06', how: 'individual', where: 'chat', timing: 'before', chose: '案 A' };
    assert.deepEqual(standing({ status: 'agreed', assessment: 'needs-choice', agreed }, 'case'), { text: 'agreed on 2026-12-06, 案 A, not built yet', waits: 'building' });
    assert.deepEqual(standing({ status: 'implemented', assessment: 'needs-choice', agreed }, 'case'), { text: 'implemented, agreed before it was built on 2026-12-06, 案 A' });
    assert.deepEqual(standing({ status: 'implemented', assessment: 'needs-choice', agreed: { ...agreed, timing: 'after' } }, 'case'), { text: 'implemented, agreed after it was built on 2026-12-06, 案 A' });
    assert.deepEqual(standing({ status: 'implemented', agreed: { on: '2026-12-08', timing: 'after' } }, 'work'), { text: 'implemented, confirmed after it was built on 2026-12-08' });
  });
});

describe('parseArguments', () => {
  it('reads repeated specs, flags and values', () => {
    const { options, positional } = parseArguments(['dpop/nonce/x', '--spec', 'RFC 1 §1', '--spec', 'RFC 2 §2', '--built', '--all', '--how', 'bulk']);
    assert.deepEqual(positional, ['dpop/nonce/x']);
    assert.deepEqual(options, { spec: ['RFC 1 §1', 'RFC 2 §2'], built: true, all: true, how: 'bulk' });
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
  after(() => rmSync(root, { recursive: true, force: true }));
  const read = (name) => readFileSync(join(root, LEDGER_ROOT, name), 'utf8');
  const confirmation = ['--how', 'bulk', '--where', 'chat', '--said', '全部見た', '--on', '2026-12-08'];
  const specDefined = ['--assessment', 'spec-defined', '--spec', 'RFC 9449 §8'];

  it('starts a work, and refuses a plan whose work is not started', () => {
    assert.throws(() => run('plan', ['dpop-nonce/issue-nonce', '--title', 'x'], root), /No work dpop-nonce: start it with pnpm ledger:work dpop-nonce/);
    const said = run('work', ['dpop-nonce', '--title', 'DPoP の nonce を返す', '--on', '2026-12-06'], root);
    assert.match(said[0], /Wrote apps\/ledger\/src\/content\/docs\/dpop-nonce\/index\.md/);
    assert.throws(() => run('work', ['dpop-nonce', '--title', 'x'], root), /exists already/);
    assert.throws(() => run('work', ['DPoP nonce', '--title', 'x'], root), /lower-case words joined by hyphens/);
  });

  it('writes a plan under its work and adds it to ## 実装方針 of the work, and refuses a case whose plan is not started', () => {
    assert.throws(() => run('case', ['dpop-nonce/issue-nonce/nonce-value', '--title', 'x', ...specDefined], root), /No plan dpop-nonce\/issue-nonce: start it with pnpm ledger:plan dpop-nonce\/issue-nonce/);
    const said = run('plan', ['dpop-nonce/issue-nonce', '--title', 'nonce を発行する'], root);
    assert.match(said[0], /Wrote apps\/ledger\/src\/content\/docs\/dpop-nonce\/issue-nonce\/index\.md/);
    assert.match(said[1], /Added the plan to ## 実装方針 of apps\/ledger\/src\/content\/docs\/dpop-nonce\/index\.md/);
    assert.match(read('dpop-nonce/index.md'), /- TODO: \[nonce を発行する\]\(\.\/issue-nonce\/\) が何を決めるページか/);
    assert.throws(() => run('plan', ['dpop-nonce/issue-nonce', '--title', 'x'], root), /exists already/);
    assert.throws(() => run('plan', ['dpop-nonce', '--title', 'x'], root), /Name the plan <work>\/<plan>/);
    assert.throws(() => run('plan', ['dpop-nonce/index', '--title', 'x'], root), /Name the plan <work>\/<plan>/);
  });

  it('writes a case beside its plan and adds it to ## 検討事項 of the plan', () => {
    const said = run('case', ['dpop-nonce/issue-nonce/nonce-value', '--title', 'nonce の値を作るとき', ...specDefined], root);
    assert.match(said[0], /Wrote apps\/ledger\/src\/content\/docs\/dpop-nonce\/issue-nonce\/nonce-value\.md/);
    assert.match(said[1], /Added the case to ## 検討事項 of apps\/ledger\/src\/content\/docs\/dpop-nonce\/issue-nonce\/index\.md/);
    assert.match(read('dpop-nonce/issue-nonce/index.md'), /- TODO: \[nonce の値を作るとき\]\(\.\/nonce-value\/\) が、実装のどの部分から出てきた検討で/);
    assert.throws(() => run('case', ['dpop-nonce/issue-nonce/nonce-value', '--title', 'x', ...specDefined], root), /exists already/);
    assert.throws(() => run('case', ['dpop-nonce/nonce-value', '--title', 'x', ...specDefined], root), /Name the case <work>\/<plan>\/<case>/);
  });

  it('writes nothing when the case cannot be written', () => {
    const before = read('dpop-nonce/issue-nonce/index.md');
    assert.throws(() => run('case', ['dpop-nonce/issue-nonce/second', '--title', 'x', '--assessment', 'obvious', '--spec', 'RFC 1 §1'], root), /--assessment/);
    assert.equal(read('dpop-nonce/issue-nonce/index.md'), before);
  });

  // The plan links nonce-value first (it was made first), so it is read first, whatever the alphabet says.
  it('lists the works with their plans and cases in the order to read them, and what waits for a person', () => {
    run('case', ['dpop-nonce/issue-nonce/nonce-reuse', '--title', 'nonce が再び使われたとき', '--assessment', 'needs-choice', '--spec', 'RFC 9449 §8'], root);
    run('built', ['dpop-nonce', 'dpop-nonce/issue-nonce', 'dpop-nonce/issue-nonce/nonce-value'], root);
    assert.deepEqual(run('list', [], root), [
      'dpop-nonce: DPoP の nonce を返す (2026-12-06) — implemented, waits for confirmation',
      '  dpop-nonce/issue-nonce: nonce を発行する — implemented, waits for confirmation',
      '    dpop-nonce/issue-nonce/nonce-value: nonce の値を作るとき — spec-defined, implemented, waits for confirmation',
      '    dpop-nonce/issue-nonce/nonce-reuse: nonce が再び使われたとき — needs-choice, proposed, waits for agreement',
      '',
      'Waits for a person to agree (1): dpop-nonce/issue-nonce/nonce-reuse',
      'Waits for a person to confirm (3): dpop-nonce, dpop-nonce/issue-nonce, dpop-nonce/issue-nonce/nonce-value',
      'Waits to be built (0): none',
    ]);
    assert.throws(() => run('list', ['par'], root), /No work par/);
  });

  it('confirms a record alone when a person read that page only', () => {
    assert.deepEqual(run('confirm', ['dpop-nonce', ...confirmation], root), ['Updated apps/ledger/src/content/docs/dpop-nonce/index.md.']);
    assert.doesNotMatch(read('dpop-nonce/issue-nonce/index.md'), /agreed:/);
  });

  it('confirms what is still unconfirmed under a record a person read whole, the plan and its cases', () => {
    assert.deepEqual(run('confirm', ['dpop-nonce/issue-nonce', '--all', ...confirmation], root), [
      'Updated apps/ledger/src/content/docs/dpop-nonce/issue-nonce/index.md.',
      'Updated apps/ledger/src/content/docs/dpop-nonce/issue-nonce/nonce-value.md.',
    ]);
    assert.match(read('dpop-nonce/issue-nonce/index.md'), /timing: after/);
    assert.match(read('dpop-nonce/issue-nonce/nonce-reuse.md'), /status: proposed/);
    assert.throws(() => run('confirm', ['dpop-nonce', '--all', ...confirmation], root), /No record named waits/);
  });

  it('confirms every unconfirmed record of the ledger at once', () => {
    run('work', ['par', '--title', 'PAR を受け付ける', '--on', '2026-12-07'], root);
    run('plan', ['par/store-request', '--title', 'リクエストを保存する'], root);
    run('built', ['par', 'par/store-request'], root);
    run('object', ['dpop-nonce/issue-nonce/nonce-value', '--said', '乱数の長さが足りない', '--on', '2026-12-09'], root);
    run('built', ['dpop-nonce/issue-nonce/nonce-value'], root);
    assert.deepEqual(run('confirm', ['--unconfirmed', ...confirmation], root), [
      'Updated apps/ledger/src/content/docs/dpop-nonce/issue-nonce/nonce-value.md.',
      'Updated apps/ledger/src/content/docs/par/index.md.',
      'Updated apps/ledger/src/content/docs/par/store-request/index.md.',
    ]);
    assert.throws(() => run('confirm', ['--unconfirmed', ...confirmation], root), /No record waits/);
    assert.equal(run('list', [], root)[0], 'par: PAR を受け付ける (2026-12-07) — implemented, confirmed after it was built on 2026-12-08');
  });

  it('says which plans and cases under a built record still wait to be built, but not the ones that wait for a person', () => {
    const other = mkdtempSync(join(tmpdir(), 'ledger-'));
    try {
      run('work', ['par', '--title', 'PAR を受け付ける', '--on', '2026-12-07'], other);
      run('plan', ['par/store-request', '--title', 'リクエストを保存する'], other);
      run('case', ['par/store-request/request-uri', '--title', 'request_uri を返すとき', '--assessment', 'spec-defined', '--spec', 'RFC 9126 §2.2'], other);
      run('case', ['par/store-request/expired-uri', '--title', 'request_uri の期限が切れたとき', '--assessment', 'needs-choice', '--spec', 'RFC 9126 §2.2'], other);
      assert.deepEqual(run('built', ['par'], other), [
        'Updated apps/ledger/src/content/docs/par/index.md.',
        'The plan par/store-request is not built yet: run pnpm ledger:built par/store-request once it is.',
        'The case par/store-request/request-uri is not built yet: run pnpm ledger:built par/store-request/request-uri once it is.',
      ]);
      assert.deepEqual(run('built', ['par/store-request'], other), [
        'Updated apps/ledger/src/content/docs/par/store-request/index.md.',
        'The case par/store-request/request-uri is not built yet: run pnpm ledger:built par/store-request/request-uri once it is.',
      ]);
      run('work', ['jarm', '--title', 'JARM で応答する', '--on', '2026-12-08'], other);
      run('plan', ['jarm/sign-response', '--title', '応答に署名する'], other);
      run('case', ['jarm/sign-response/signed-response', '--title', '応答に署名するとき', '--assessment', 'spec-defined', '--spec', 'RFC 9126 §2.2'], other);
      assert.deepEqual(run('built', ['jarm', 'jarm/sign-response', 'jarm/sign-response/signed-response'], other), [
        'Updated apps/ledger/src/content/docs/jarm/index.md.',
        'Updated apps/ledger/src/content/docs/jarm/sign-response/index.md.',
        'Updated apps/ledger/src/content/docs/jarm/sign-response/signed-response.md.',
      ]);
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
  });

  it('refuses an unknown command or record', () => {
    assert.throws(() => run('approve', ['dpop-nonce/issue-nonce/nonce-value'], root), /one of work, plan, case, built, agree, confirm, object, list/);
    assert.throws(() => run('object', ['dpop-nonce/issue-nonce/none', '--said', 'x'], root), /No record dpop-nonce\/issue-nonce\/none/);
    assert.throws(() => run('built', [], root), /Name at least one record/);
  });
});
