import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { appendToSection, markAgreed, markBuilt, markConfirmed, markObjected, newCase, newWork, parseArguments, planCase, run, standing, today } from './ledger.mjs';
import { LEDGER_ROOT, NOT_IMPLEMENTED, lintLedger } from './lint-ledger.mjs';

const WORK = newWork({ title: '使用済みの認可コードを拒否する', started: '2026-12-06' });
const CHOICE = newCase({ title: '認可コードが 2 回使われたとき', assessment: 'needs-choice', specs: ['RFC 6749 §4.1.2'] });
const SPEC_DEFINED = newCase({ title: 'nonce の値を作るとき', assessment: 'spec-defined', specs: ['RFC 9449 §8'] });

/** The front matter of a record as lines. */
function frontMatter(source) {
  return source.split('---')[1].trim().split('\n');
}

/** The level-2 headings of a record. */
function headings(source) {
  return source.split('\n').filter((line) => line.startsWith('## '));
}

/** The section of a record under a heading, without the heading. */
function section(source, heading) {
  // The line of the heading, whole: ## 実装 is not the start of ## 実装の計画.
  const start = source.indexOf(`## ${heading}\n`);
  const end = source.indexOf('\n## ', start + 1);
  return source.slice(start + heading.length + 4, end < 0 ? undefined : end).trim();
}

/** What Claude writes under ## 実装 once a record is built: the file by its path, and the function. */
const IMPLEMENTATION = '`apps/hono/src/oidc-provider/features/dpop/nonce.ts` の `issueDpopNonce()` が、nonce の値を作ります。';

/** A record whose ## 実装 says what was built, in place of the words of the template. */
function written(source, implementation = IMPLEMENTATION) {
  return source.replace(NOT_IMPLEMENTED, implementation);
}

/** A case built and implemented without an agreement, as ledger:built leaves a spec-defined case. */
const BUILT = markBuilt(written(SPEC_DEFINED));

describe('newWork', () => {
  it('writes the headings of a work: what is done, why, the plan of how, and what was built', () => {
    assert.deepEqual(headings(WORK), ['## したこと', '## 背景', '## 実装の計画', '## 実装', '## 合意', '## 経緯']);
  });

  it('says under ## 実装 that the work is not built yet', () => {
    assert.equal(section(WORK, '実装'), 'まだ実装していません。');
  });

  it('starts proposed on the day given, and says nobody has confirmed it yet', () => {
    assert.ok(frontMatter(WORK).includes('status: proposed'));
    assert.ok(frontMatter(WORK).includes('started: 2026-12-06'));
    assert.match(section(WORK, '合意'), /^人の確認はまだです/);
  });

  it('leaves TODOs that lint-ledger reports until they are written', () => {
    const context = { fileText: () => undefined, specText: () => undefined, conformanceText: '' };
    assert.deepEqual(lintLedger([{ path: `${LEDGER_ROOT}/code-reuse/index.md`, source: WORK }], context).map(({ rule }) => rule), ['todo']);
  });

  it('requires a title and the day it started', () => {
    assert.throws(() => newWork({ started: '2026-12-06' }), /--title/);
    assert.throws(() => newWork({ title: 'x', started: '12/6' }), /--on/);
  });
});

describe('newCase', () => {
  it('writes every heading, and 比べた案 only for a case that needs a choice', () => {
    assert.deepEqual(headings(CHOICE), ['## したこと', '## 根拠', '## 比べた案', '## 実装', '## 確かめ方', '## 合意', '## 経緯']);
    assert.deepEqual(headings(SPEC_DEFINED), ['## したこと', '## 根拠', '## 実装', '## 確かめ方', '## 合意', '## 経緯']);
  });

  it('says under ## 実装 that the case is not built yet', () => {
    assert.equal(section(CHOICE, '実装'), 'まだ実装していません。');
    assert.equal(section(SPEC_DEFINED, '実装'), 'まだ実装していません。');
  });

  it('starts proposed, with a quotation to fill for every spec', () => {
    const source = newCase({ title: 'x', assessment: 'spec-defined', specs: ['RFC 9449 §8', 'RFC 9449 §9'] });
    assert.ok(frontMatter(source).includes('status: proposed'));
    assert.match(source, /> — RFC 9449 §8\n/);
    assert.match(source, /> — RFC 9449 §9\n/);
  });

  it('leaves TODOs that lint-ledger reports until they are written', () => {
    const context = { fileText: () => undefined, specText: () => undefined, conformanceText: '' };
    const rules = lintLedger([{ path: `${LEDGER_ROOT}/code-reuse/x.md`, source: CHOICE }], context).map(({ rule }) => rule);
    assert.ok(rules.includes('todo'));
  });

  it('requires a title, an assessment and a spec', () => {
    assert.throws(() => newCase({ assessment: 'spec-defined', specs: ['RFC 1 §1'] }), /--title/);
    assert.throws(() => newCase({ title: 'x', assessment: 'obvious', specs: ['RFC 1 §1'] }), /--assessment/);
    assert.throws(() => newCase({ title: 'x', assessment: 'spec-defined', specs: [] }), /--spec/);
  });
});

describe('planCase', () => {
  it('adds an item to the plan of the work that links the case and asks how it is implemented', () => {
    const planned = planCase(WORK, { name: 'code-used-twice', title: '認可コードが 2 回使われたとき' });
    assert.equal(section(planned, '実装の計画').split('\n').at(-1), '- TODO: [認可コードが 2 回使われたとき](./code-used-twice/) をどう実装するかを書く。');
    assert.deepEqual(frontMatter(planned), frontMatter(WORK));
  });

  it('adds the items of further cases to the same list', () => {
    const planned = planCase(planCase(WORK, { name: 'a', title: 'A' }), { name: 'b', title: 'B' });
    assert.deepEqual(section(planned, '実装の計画').split('\n').slice(-2), ['- TODO: [A](./a/) をどう実装するかを書く。', '- TODO: [B](./b/) をどう実装するかを書く。']);
  });
});

describe('markBuilt', () => {
  it('builds a spec-defined case before anyone agrees, leaving it unconfirmed', () => {
    assert.ok(frontMatter(BUILT).includes('status: implemented'));
    assert.ok(!BUILT.includes('agreed:'));
  });

  it('builds a work before anyone agrees, leaving it unconfirmed', () => {
    const built = markBuilt(written(WORK), 'work');
    assert.ok(frontMatter(built).includes('status: implemented'));
    assert.ok(!built.includes('agreed:'));
  });

  it('refuses to build a case that needs a choice before it is agreed', () => {
    assert.throws(() => markBuilt(CHOICE), /needs a choice is built only once agreed/);
  });

  it('builds an agreed case, keeping its agreement', () => {
    const agreed = markAgreed(CHOICE, { how: 'individual', where: 'chat', chose: '案 A', said: '案 A でよい', on: '2026-12-06' });
    const built = markBuilt(written(agreed));
    assert.ok(frontMatter(built).includes('status: implemented'));
    assert.ok(frontMatter(built).includes('agreed: { on: 2026-12-06, how: individual, where: chat, timing: before, chose: 案 A }'));
  });

  it('keeps what ## 実装 says', () => {
    assert.equal(section(BUILT, '実装'), IMPLEMENTATION);
  });

  it('refuses a record whose ## 実装 still says it is not built', () => {
    assert.throws(() => markBuilt(SPEC_DEFINED), /^Error: Say under ## 実装 what was built, in place of "まだ実装していません。", before the record is marked built: /);
    assert.throws(() => markBuilt(WORK, 'work'), /Say under ## 実装 what was built/);
    assert.throws(() => markBuilt(written(SPEC_DEFINED, `まだ実装していません。${IMPLEMENTATION}`)), /Say under ## 実装 what was built/);
  });

  it('refuses a record whose ## 実装 names no file of the repository', () => {
    assert.throws(() => markBuilt(written(SPEC_DEFINED, '`issueDpopNonce()` が nonce の値を作ります。')), /Say under ## 実装 what was built/);
    assert.throws(() => markBuilt(written(SPEC_DEFINED, 'DPoP の機能の関数が nonce の値を作ります。')), /Say under ## 実装 what was built/);
  });

  it('refuses a record without ## 実装', () => {
    assert.throws(() => markBuilt(SPEC_DEFINED.replace('## 実装\n\nまだ実装していません。\n\n', '')), /Say under ## 実装 what was built/);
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

  it('refuses an agreement made after building while ## 実装 does not say what was built', () => {
    const options = { how: 'bulk', where: 'board', chose: '案 B', said: 'まとめて', built: true, on: '2026-12-06' };
    assert.throws(() => markAgreed(CHOICE, options), /Say under ## 実装 what was built/);
  });

  it('marks an agreement made after building implemented, with timing after', () => {
    const agreed = markAgreed(written(CHOICE), { how: 'bulk', where: 'board', chose: '案 B', said: 'まとめて', built: true, on: '2026-12-06' });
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

  it('confirms a work a person read after it was built', () => {
    const confirmed = markConfirmed(markBuilt(written(WORK), 'work'), { how: 'individual', where: 'chat', said: '計画を読んだ。よい', on: '2026-12-08' });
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
    const objected = markObjected(markBuilt(written(WORK), 'work'), { said: '計画の 2：なぜ定数を関数の中へ移したのか', on: '2026-12-09' });
    assert.ok(frontMatter(objected).includes('status: discussing'));
    assert.equal(section(objected, '合意'), '- 2026-12-09：気になる点が返された。計画の 2：なぜ定数を関数の中へ移したのか');
    assert.ok(frontMatter(markBuilt(objected, 'work')).includes('status: implemented'));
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

describe('standing', () => {
  it('says what a record waits for', () => {
    assert.deepEqual(standing({ status: 'proposed' }, 'work'), { text: 'planned, not built yet', waits: 'building' });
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
    const { options, positional } = parseArguments(['dpop/x', '--spec', 'RFC 1 §1', '--spec', 'RFC 2 §2', '--built', '--cases', '--how', 'bulk']);
    assert.deepEqual(positional, ['dpop/x']);
    assert.deepEqual(options, { spec: ['RFC 1 §1', 'RFC 2 §2'], built: true, cases: true, how: 'bulk' });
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
  /** Write under ## 実装 of records what was built, as Claude does before ledger:built. */
  const build = (names, at = root) => {
    for (const name of names) {
      const file = join(at, LEDGER_ROOT, name);
      writeFileSync(file, written(readFileSync(file, 'utf8')));
    }
  };
  const confirmation = ['--how', 'bulk', '--where', 'chat', '--said', '全部見た', '--on', '2026-12-08'];

  it('starts a work, and refuses a case whose work is not started', () => {
    assert.throws(() => run('case', ['dpop-nonce/nonce-value', '--title', 'x', '--assessment', 'spec-defined', '--spec', 'RFC 9449 §8'], root), /No work dpop-nonce: start it with pnpm ledger:work dpop-nonce/);
    const said = run('work', ['dpop-nonce', '--title', 'DPoP の nonce を返す', '--on', '2026-12-06'], root);
    assert.match(said[0], /Wrote apps\/ledger\/src\/content\/docs\/dpop-nonce\/index\.md/);
    assert.equal(said[1], 'Once it is built, say under ## 実装 what was built, then run pnpm ledger:built dpop-nonce.');
    assert.throws(() => run('work', ['dpop-nonce', '--title', 'x'], root), /exists already/);
    assert.throws(() => run('work', ['DPoP nonce', '--title', 'x'], root), /lower-case words joined by hyphens/);
  });

  it('writes a case beside its work and adds it to the plan of the work', () => {
    const said = run('case', ['dpop-nonce/nonce-value', '--title', 'nonce の値を作るとき', '--assessment', 'spec-defined', '--spec', 'RFC 9449 §8'], root);
    assert.match(said[0], /Wrote apps\/ledger\/src\/content\/docs\/dpop-nonce\/nonce-value\.md/);
    assert.match(said[1], /Added the case to ## 実装の計画 of apps\/ledger\/src\/content\/docs\/dpop-nonce\/index\.md/);
    assert.equal(said[2], 'Once it is built, say under ## 実装 of the case which code does it, then run pnpm ledger:built dpop-nonce/nonce-value.');
    assert.match(read('dpop-nonce/index.md'), /- TODO: \[nonce の値を作るとき\]\(\.\/nonce-value\/\) をどう実装するかを書く。/);
    assert.throws(() => run('case', ['dpop-nonce/nonce-value', '--title', 'x', '--assessment', 'spec-defined', '--spec', 'RFC 1 §1'], root), /exists already/);
    assert.throws(() => run('case', ['dpop-nonce', '--title', 'x', '--assessment', 'spec-defined', '--spec', 'RFC 1 §1'], root), /Name the case <work>\/<case>/);
  });

  it('writes nothing when the case cannot be written', () => {
    const before = read('dpop-nonce/index.md');
    assert.throws(() => run('case', ['dpop-nonce/second', '--title', 'x', '--assessment', 'obvious', '--spec', 'RFC 1 §1'], root), /--assessment/);
    assert.equal(read('dpop-nonce/index.md'), before);
  });

  it('marks no record built while one of them does not say what was built, and names it', () => {
    build(['dpop-nonce/index.md']);
    const before = read('dpop-nonce/index.md');
    assert.throws(
      () => run('built', ['dpop-nonce', 'dpop-nonce/nonce-value'], root),
      /^Error: apps\/ledger\/src\/content\/docs\/dpop-nonce\/nonce-value\.md: Say under ## 実装 what was built/,
    );
    assert.equal(read('dpop-nonce/index.md'), before);
    assert.throws(() => run('built', ['dpop-nonce/nonce-value'], root), /^Error: Say under ## 実装 what was built/);
  });

  it('lists the works with their cases and what waits for a person', () => {
    run('case', ['dpop-nonce/nonce-reuse', '--title', 'nonce が再び使われたとき', '--assessment', 'needs-choice', '--spec', 'RFC 9449 §8'], root);
    build(['dpop-nonce/nonce-value.md']);
    run('built', ['dpop-nonce', 'dpop-nonce/nonce-value'], root);
    assert.deepEqual(run('list', [], root), [
      'dpop-nonce: DPoP の nonce を返す (2026-12-06) — implemented, waits for confirmation',
      '  dpop-nonce/nonce-reuse: nonce が再び使われたとき — needs-choice, proposed, waits for agreement',
      '  dpop-nonce/nonce-value: nonce の値を作るとき — spec-defined, implemented, waits for confirmation',
      '',
      'Waits for a person to agree (1): dpop-nonce/nonce-reuse',
      'Waits for a person to confirm (2): dpop-nonce, dpop-nonce/nonce-value',
      'Waits to be built (0): none',
    ]);
    assert.throws(() => run('list', ['par'], root), /No work par/);
  });

  it('confirms what is still unconfirmed of a work a person read whole, the work and its cases', () => {
    assert.deepEqual(run('confirm', ['dpop-nonce', '--cases', ...confirmation], root), [
      'Updated apps/ledger/src/content/docs/dpop-nonce/index.md.',
      'Updated apps/ledger/src/content/docs/dpop-nonce/nonce-value.md.',
    ]);
    assert.match(read('dpop-nonce/index.md'), /timing: after/);
    assert.match(read('dpop-nonce/nonce-reuse.md'), /status: proposed/);
    assert.throws(() => run('confirm', ['dpop-nonce', '--cases', ...confirmation], root), /No record of the work waits/);
  });

  it('confirms every unconfirmed record of the ledger at once', () => {
    run('work', ['par', '--title', 'PAR を受け付ける', '--on', '2026-12-07'], root);
    build(['par/index.md']);
    run('built', ['par'], root);
    run('object', ['dpop-nonce/nonce-value', '--said', '乱数の長さが足りない', '--on', '2026-12-09'], root);
    run('built', ['dpop-nonce/nonce-value'], root);
    assert.deepEqual(run('confirm', ['--unconfirmed', ...confirmation], root), [
      'Updated apps/ledger/src/content/docs/dpop-nonce/nonce-value.md.',
      'Updated apps/ledger/src/content/docs/par/index.md.',
    ]);
    assert.throws(() => run('confirm', ['--unconfirmed', ...confirmation], root), /No record waits/);
    assert.equal(run('list', [], root)[0], 'par: PAR を受け付ける (2026-12-07) — implemented, confirmed after it was built on 2026-12-08');
  });

  it('says which cases of a built work still wait to be built, but not the ones that wait for a person', () => {
    const other = mkdtempSync(join(tmpdir(), 'ledger-'));
    try {
      run('work', ['par', '--title', 'PAR を受け付ける', '--on', '2026-12-07'], other);
      run('case', ['par/request-uri', '--title', 'request_uri を返すとき', '--assessment', 'spec-defined', '--spec', 'RFC 9126 §2.2'], other);
      run('case', ['par/expired-uri', '--title', 'request_uri の期限が切れたとき', '--assessment', 'needs-choice', '--spec', 'RFC 9126 §2.2'], other);
      build(['par/index.md'], other);
      assert.deepEqual(run('built', ['par'], other), [
        'Updated apps/ledger/src/content/docs/par/index.md.',
        'The case par/request-uri is not built yet: run pnpm ledger:built par/request-uri once it is.',
      ]);
      run('work', ['jarm', '--title', 'JARM で応答する', '--on', '2026-12-08'], other);
      run('case', ['jarm/signed-response', '--title', '応答に署名するとき', '--assessment', 'spec-defined', '--spec', 'RFC 9126 §2.2'], other);
      build(['jarm/index.md', 'jarm/signed-response.md'], other);
      assert.deepEqual(run('built', ['jarm', 'jarm/signed-response'], other), [
        'Updated apps/ledger/src/content/docs/jarm/index.md.',
        'Updated apps/ledger/src/content/docs/jarm/signed-response.md.',
      ]);
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
  });

  it('refuses an unknown command or record', () => {
    assert.throws(() => run('approve', ['dpop-nonce/nonce-value'], root), /one of work, case, built, agree, confirm, object, list/);
    assert.throws(() => run('object', ['dpop-nonce/none', '--said', 'x'], root), /No record dpop-nonce\/none/);
    assert.throws(() => run('built', [], root), /Name at least one record/);
  });
});
