import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  lintLedger,
  lintRepository,
  markdownHeadingNumbers,
  normalize,
  ownSectionText,
  sectionText,
  sectionsHolding,
  specFileOf,
  specLines,
  specSections,
} from './lint-ledger.mjs';

const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const WORK_PATH = 'apps/ledger/src/content/docs/code-reuse/index.md';
const PLAN_PATH = 'apps/ledger/src/content/docs/code-reuse/reject-reuse/index.md';
const PATH = 'apps/ledger/src/content/docs/code-reuse/reject-reuse/code-used-twice.md';

/** A plain-text RFC of two pages, with the page footer and header between them. */
const RFC = [
  'Internet Engineering Task Force (IETF)                     A. Author',
  '',
  '1.  Introduction',
  '',
  '   The server MUST deny the request.',
  '',
  '2.  Tokens',
  '',
  '   A token is a string representing an',
  '',
  'Author                       Standards Track                    [Page 1]',
  '\f',
  'RFC 9999                     Example                        October 2012',
  '',
  '   authorization issued to the client.',
  '',
  '2.1.  Refresh',
  '',
  '   Refresh tokens are long-lived.',
  '',
  '3.  Security',
  '',
  '   Keep secrets secret.',
].join('\n');

/**
 * A plain-text OpenID Foundation spec of three pages. Its running header is the
 * title and the date, indented, where an RFC has its number.
 */
const OIDF = [
  'Final                                                        A. Author',
  '',
  '6.3.2.  Signed Request Object',
  '',
  '   The Authorization Server MUST return an error if signature validation',
  '   fails.',
  '',
  '6.3.3.  Request Parameter Assembly and Validation',
  '',
  '   If the same parameter exists both in the',
  '',
  'Author, et al.                                                 [Page 1]',
  '\f',
  '                         Example Spec 1.0           December 2023',
  '',
  '   Request Object and the OAuth Authorization Request parameters, the',
  '   parameter in the Request Object is used.',
  '',
  'Author, et al.                                                 [Page 2]',
  '\f',
  '                         Example Spec 1.0           December 2023',
  '',
  '7.  Self-Issued OpenID Provider',
  '',
  '   A page of its own.',
].join('\n');

/**
 * The Markdown (mmark) source of an OpenID Foundation spec that has no text
 * version. Its headings carry no number; a list item and a line of a code
 * fence start like a numbered heading of a plain-text copy.
 */
const MMARK = [
  '%%%',
  'title = "Example Profile"',
  '%%%',
  '',
  '.# Abstract',
  '',
  'An abstract, which has no number.',
  '',
  '{mainmatter}',
  '',
  '# Scope',
  '',
  'This document profiles OAuth.',
  '',
  '# Profile',
  '',
  '## Requirements for authorization servers',
  '',
  '### General requirements',
  '',
  'Authorization servers',
  '',
  ' 1. shall only issue sender-constrained access tokens;',
  '1. shall only accept its issuer identifier value as a string in the',
  '    `aud` claim received in client authentication assertions;',
  '',
  '```',
  '# not a heading',
  '```',
  '',
  '### Authorization endpoint flows',
  '',
  'Authorization servers shall require PKCE.',
  '',
  '## Requirements for clients',
  '',
  'Clients shall use PKCE.',
  '',
  '{backmatter}',
  '',
  '# Acknowledgements',
  '',
  'Thanks to everyone.',
].join('\n');

const CONTEXT = {
  fileText: (file) => (file === 'packages/core/src/a.test.ts' ? "describe('reuse', () => { it('rejects it', () => {}) })" : undefined),
  specText: (file) => (file === 'rfc9999.txt' ? RFC : undefined),
  conformanceText: 'oidcc-codereuse,oidcc-codereuse-30seconds',
};

/** The source of a record from its front matter fields, without those that are undefined, and its body. */
function source(fields, body) {
  const yaml = Object.entries(fields).filter(([, value]) => value !== undefined).map(([key, value]) => `${key}: ${value}`).join('\n');
  return `---\n${yaml}\n---\n\n${body}`;
}

/** A case whose front matter fields are replaced or removed (undefined) by the given ones. */
function record(fields = {}, body = BODY) {
  return source({ title: '認可コードが 2 回使われたとき', description: '使用済みの認可コードが届いたときに、OP が何をするか。', status: 'proposed', assessment: 'spec-defined', specs: '[RFC 9999 §1]', focus: '[unused]', ...fields }, body);
}

/** A plan whose front matter fields are replaced or removed (undefined) by the given ones. */
function plan(fields = {}, body = PLAN_BODY) {
  return source({ title: '使用済みの認可コードを core で拒否する', description: 'core が使用済みの認可コードを拒否する実装。', status: 'proposed', focus: '[unused]', ...fields }, body);
}

/** A work whose front matter fields are replaced or removed (undefined) by the given ones. */
function work(fields = {}, body = WORK_BODY) {
  return source({ title: '使用済みの認可コードを拒否する', description: '使用済みの認可コードを拒否する対応。', status: 'proposed', started: '2026-12-06', ...fields }, body);
}

/** The link of the work to its plan, and of the plan to its case. */
const PLAN_LINK = '[使用済みの認可コードを core で拒否する](./reject-reuse/)';
const CASE_LINK = '[認可コードが 2 回使われたとき](./code-used-twice/)';

const BRIEF = `## このページを読む目的

何のためのページかを書く。

## 判断してほしいこと

- これでよいか。
`;

const DIAGRAM = `\`\`\`mermaid
flowchart TD
  token["トークンリクエスト"] --> unused["使用済みかを確かめる"]:::changed
  unused --> issue["トークンを発行する"]
\`\`\``;

const WORK_BODY = `${BRIEF}
## 全体像

${DIAGRAM}

使用済みかを確かめる箱を変える。

## したこと

使用済みの認可コードを拒否する。

## 背景

漏れた認可コードで、トークンを取らせないため。

## 実装方針

1. ${PLAN_LINK}：core が拒否する。

## 合意

人の確認はまだです。

## 経緯

- 足した。
`;

const CODE = `\`\`\`ts title="packages/core/src/a.ts"
export function reject() {}
\`\`\``;

const PLAN_BODY = `${BRIEF}
## いま見ているところ

使用済みかを確かめる箱を扱う。

## 実装

core が拒否する。

${CODE}

## 検討事項

- ${CASE_LINK}：拒否するかどうか。

## 合意

人の確認はまだです。

## 経緯

- 足した。
`;

const LEAD = '使用済みの認可コードを受けたときに、拒否するかどうかを決める必要がある。';
const WHY = '**なぜこの条文を引くか**：拒否するかどうかを定めている。';
const WHAT = '**この条文から決まること**：拒否する。';

const BODY = `${BRIEF}
## いま見ているところ

使用済みかを確かめる箱の中の、拒否するかどうかを扱う。

## したこと

拒否する。

## 根拠

${LEAD}

${WHY}

> The server MUST
> deny the request.
>
> — RFC 9999 §1

${WHAT}

## 確かめ方

テスト。

## 合意

まだ合意していない。

## 経緯

- 足した。
`;

/** The rules the records break, each given as [path, source]. */
function rulesOf(records, context = CONTEXT) {
  return lintLedger(records.map(([path, text]) => ({ path, source: text })), context).map(({ rule }) => rule);
}

/** The rules a case breaks, given its source; it stands under a work and a plan that break none. */
function rules(caseSource, context = CONTEXT, path = PATH) {
  return rulesOf([[WORK_PATH, work()], [PLAN_PATH, plan()], [path, caseSource]], context);
}

/** The rules a plan breaks, given its source; it has one case, which breaks none. */
function planRules(planSource) {
  return rulesOf([[WORK_PATH, work()], [PLAN_PATH, planSource], [PATH, record()]]);
}

/** The rules a work breaks, given its source; it has one plan with one case, which break none. */
function workRules(workSource) {
  return rulesOf([[WORK_PATH, workSource], [PLAN_PATH, plan()], [PATH, record()]]);
}

describe('lintLedger', () => {
  it('accepts a proposed record that quotes its spec', () => {
    assert.deepEqual(rules(record()), []);
  });

  it('rejects a record without front matter', () => {
    assert.deepEqual(rules(BODY), ['front-matter']);
  });

  it('rejects an unknown field, such as a misspelled one', () => {
    assert.deepEqual(rules(record({ stauts: 'agreed' })), ['unknown-field']);
  });

  it('rejects a status or an assessment outside their values', () => {
    assert.deepEqual(rules(record({ status: '合意済み', assessment: 'obvious' })), ['status', 'assessment']);
  });

  it('rejects a case that rests on no spec', () => {
    assert.ok(rules(record({ specs: '[]' })).includes('specs'));
  });

  it('rejects a title the sidebar cannot read on one line', () => {
    assert.deepEqual(rules(record({ title: '>-\n  認可コードが 2 回使われたとき' })), ['title']);
    assert.deepEqual(rules(record({ title: '認可コード # 2 回目' })), ['title']);
    assert.deepEqual(rules(record({ title: '"認可コード: 2 回目 # の扱い"' })), []);
    assert.deepEqual(rules(record({ title: "'It''s reused'" })), []);
  });

  it('requires a description on one line, which the pages that link to the record show', () => {
    assert.deepEqual(rules(record({ description: undefined })), ['description']);
    assert.deepEqual(rules(record({ description: '>-\n  使用済みの認可コードが届いたとき' })), ['description']);
  });

  it('rejects a heading left without text', () => {
    assert.deepEqual(rules(record({}, BODY.replace('- これでよいか。', ''))), ['empty-section']);
    assert.deepEqual(workRules(work({}, WORK_BODY.replace('漏れた認可コードで、トークンを取らせないため。', ''))), ['empty-section']);
  });

  describe('works', () => {
    it('accepts a work that links its plan', () => {
      assert.deepEqual(workRules(work()), []);
    });

    it('lets a work be built before anyone confirms it', () => {
      assert.deepEqual(workRules(work({ status: 'implemented' })), []);
      assert.deepEqual(workRules(work({ status: 'implemented', agreed: '{ on: 2026-12-08, how: bulk, where: chat, timing: after }' })), []);
    });

    it('requires an agreed work to say how it was agreed, and no agreement while it is discussed', () => {
      assert.deepEqual(workRules(work({ status: 'agreed' })), ['agreed']);
      assert.deepEqual(workRules(work({ status: 'discussing', agreed: '{ on: 2026-12-08, how: bulk, where: chat, timing: after }' })), ['agreed-too-early']);
    });

    it('requires the day the work started, on one line', () => {
      assert.deepEqual(workRules(work({ started: undefined })), ['started']);
      assert.deepEqual(workRules(work({ started: '12/6' })), ['started']);
    });

    it('rejects the fields of a plan or a case on a work', () => {
      assert.deepEqual(workRules(work({ assessment: 'spec-defined', specs: '[RFC 9999 §1]', focus: '[unused]' })), ['unknown-field', 'unknown-field', 'unknown-field']);
    });

    it('requires the headings of a work, in order, starting with why to read it and what to judge', () => {
      assert.deepEqual(workRules(work({}, WORK_BODY.replace('## 背景', '## 根拠'))), ['headings']);
      assert.deepEqual(workRules(work({}, WORK_BODY.replace(BRIEF, ''))), ['headings']);
    });

    it('requires a diagram of the flow under 全体像, in a mermaid code block', () => {
      assert.deepEqual(workRules(work({}, WORK_BODY.replace(DIAGRAM, '流れを文章で書いた。'))), ['overview']);
      assert.deepEqual(workRules(work({}, WORK_BODY.replace('```mermaid', '```text'))), ['overview']);
    });

    it('requires at least one plan', () => {
      assert.deepEqual(rulesOf([[WORK_PATH, work({}, WORK_BODY.replace(PLAN_LINK, '方針'))]]), ['no-plan']);
    });

    it('requires ## 実装方針 to link every plan of the work', () => {
      const elsewhere = WORK_BODY.replace(PLAN_LINK, '方針').replace('- 足した。', '- [方針](./reject-reuse/) を足した。');
      assert.deepEqual(workRules(work({}, elsewhere)), ['plan-not-linked']);
      assert.deepEqual(workRules(work({}, WORK_BODY.replace('./reject-reuse/', 'reject-reuse/#実装'))), []);
      assert.deepEqual(workRules(work({}, WORK_BODY.replace('./reject-reuse/', '../code-reuse/reject-reuse/'))), ['plan-not-linked']);
    });

    it('rejects a work that still has a TODO left by ledger:work', () => {
      assert.deepEqual(workRules(work({}, WORK_BODY.replace('使用済みの認可コードを拒否する。', 'TODO: 大枠で何をするかを書く。'))), ['todo']);
    });
  });

  describe('plans', () => {
    it('accepts a plan that shows its code and links its case', () => {
      assert.deepEqual(planRules(plan()), []);
    });

    it('lets a plan be built before anyone confirms it, and confirmed after', () => {
      assert.deepEqual(planRules(plan({ status: 'implemented' })), []);
      assert.deepEqual(planRules(plan({ status: 'implemented', agreed: '{ on: 2026-12-08, how: individual, where: chat, timing: after }' })), []);
      assert.deepEqual(planRules(plan({ status: 'agreed' })), ['agreed']);
    });

    it('rejects the fields of a work or a case on a plan', () => {
      assert.deepEqual(planRules(plan({ started: '2026-12-06', specs: '[RFC 9999 §1]' })), ['unknown-field', 'unknown-field']);
    });

    it('requires the headings of a plan, in order', () => {
      assert.deepEqual(planRules(plan({}, PLAN_BODY.replace('## いま見ているところ', '## 前提'))), ['headings']);
      assert.deepEqual(planRules(plan({}, WORK_BODY)), ['headings', 'code', 'case-not-linked']);
    });

    it('requires the code under 実装, in a code block that names its file', () => {
      assert.deepEqual(planRules(plan({}, PLAN_BODY.replace(CODE, 'core の関数を直す。'))), ['code']);
      assert.deepEqual(planRules(plan({}, PLAN_BODY.replace(' title="packages/core/src/a.ts"', ''))), ['code']);
      assert.deepEqual(planRules(plan({}, PLAN_BODY.replace(CODE, DIAGRAM.replace('```mermaid', '```mermaid title="flow"')))), ['code']);
      assert.deepEqual(planRules(plan({}, PLAN_BODY.replace(CODE, '').replace('拒否するかどうか。', `拒否するかどうか。\n\n${CODE}`))), ['code']);
    });

    it('reads a heading inside a code block as code', () => {
      const withMarkdown = PLAN_BODY.replace(CODE, '```md title="docs/a.md"\n## 見出し\n```');
      assert.deepEqual(planRules(plan({}, withMarkdown)), []);
    });

    it('requires ## 検討事項 to link every case of the plan', () => {
      const elsewhere = PLAN_BODY.replace(CASE_LINK, 'ケース').replace('- 足した。', '- [ケース](./code-used-twice/) を足した。');
      assert.deepEqual(planRules(plan({}, elsewhere)), ['case-not-linked']);
    });

    it('accepts a plan with no case, which says so', () => {
      const none = PLAN_BODY.replace(`- ${CASE_LINK}：拒否するかどうか。`, 'ありません。振る舞いは変えないため。');
      assert.deepEqual(rulesOf([[WORK_PATH, work()], [PLAN_PATH, plan({}, none)]]), []);
    });
  });

  describe('focus', () => {
    it('requires a plan and a case to name the nodes of the diagram of the work they deal with', () => {
      assert.deepEqual(planRules(plan({ focus: undefined })), ['focus']);
      assert.deepEqual(rules(record({ focus: '[]' })), ['focus']);
      assert.deepEqual(rules(record({ focus: 'unused' })), ['focus']);
      assert.deepEqual(rules(record({ focus: '[token, unused]' })), []);
    });

    it('rejects a node the diagram does not draw', () => {
      const violations = lintLedger([{ path: WORK_PATH, source: work() }, { path: PLAN_PATH, source: plan({ focus: '[revoke]' }) }], CONTEXT);
      assert.deepEqual(violations.map(({ rule }) => rule), ['focus']);
      assert.match(violations[0].message, /"revoke" is not a node of the diagram of the work \(token, unused, issue\)/);
    });

    it('rejects a focus the diagram cannot read on one line, or a name that is not a node id', () => {
      assert.deepEqual(rules(record({ focus: '\n  - unused' })), ['focus']);
      assert.deepEqual(rules(record({ focus: '[check-unused]' })), ['focus']);
    });

    it('leaves the nodes unchecked when the work draws no diagram, which the work reports', () => {
      assert.deepEqual(workRules(work({}, WORK_BODY.replace(DIAGRAM, '図はまだない。'))), ['overview']);
    });
  });

  describe('layout', () => {
    it('rejects a plan or a case without the record of its work', () => {
      assert.deepEqual(rulesOf([[PLAN_PATH, plan({}, PLAN_BODY.replace(CASE_LINK, 'ケース'))]]), ['work-missing']);
      assert.deepEqual(rulesOf([[PATH, record()]]), ['work-missing', 'plan-missing']);
    });

    it('rejects a case without the record of its plan', () => {
      assert.deepEqual(rulesOf([[WORK_PATH, work()], [PATH, record()]]), ['no-plan', 'plan-missing']);
    });

    it('rejects a record that is neither a work, a plan of one, nor a case of a plan', () => {
      const beside = 'apps/ledger/src/content/docs/code-reuse/code-used-twice.md';
      const deep = 'apps/ledger/src/content/docs/code-reuse/reject-reuse/token/code-used-twice.md';
      assert.deepEqual(rulesOf([[WORK_PATH, work()], [PLAN_PATH, plan({}, PLAN_BODY.replace(CASE_LINK, 'ケース'))], [beside, record()]]), ['layout']);
      assert.deepEqual(rulesOf([[WORK_PATH, work()], [PLAN_PATH, plan({}, PLAN_BODY.replace(CASE_LINK, 'ケース'))], [deep, record()]]), ['layout']);
    });

    it('rejects a name that is not lower-case words joined by hyphens', () => {
      const named = 'apps/ledger/src/content/docs/code-reuse/reject-reuse/Code_Used_Twice.md';
      assert.deepEqual(rules(record(), CONTEXT, named), ['case-not-linked', 'name']);
    });
  });

  describe('agreement', () => {
    it('requires an agreed record to say how it was agreed', () => {
      assert.deepEqual(rules(record({ status: 'agreed' })), ['agreed']);
    });

    it('lets a case the spec leaves no choice in be built before anyone agrees', () => {
      const fields = { status: 'implemented', tests: "['packages/core/src/a.test.ts › reuse › rejects it']" };
      assert.deepEqual(rules(record(fields)), []);
    });

    it('requires a case that needs a choice to be agreed before it is built', () => {
      const body = BODY.replace('## 確かめ方', '## 比べた案\n\n- 案 A\n\n## 確かめ方');
      const fields = { assessment: 'needs-choice', status: 'implemented', tests: "['packages/core/src/a.test.ts › reuse › rejects it']" };
      assert.deepEqual(rules(record(fields, body)), ['agreed']);
    });

    it('requires an agreement to say whether it came before or after building', () => {
      assert.deepEqual(rules(record({ status: 'agreed', agreed: '{ on: 2026-12-06, how: bulk, where: board }' })), ['agreed']);
      assert.deepEqual(rules(record({ status: 'agreed', agreed: '{ on: 2026-12-06, how: bulk, where: board, timing: after }' })), ['agreed']);
    });

    it('accepts an agreement with its date, way and place', () => {
      assert.deepEqual(rules(record({ status: 'agreed', agreed: '{ on: 2026-12-06, how: bulk, where: board, timing: before }' })), []);
    });

    it('accepts a confirmation made after the behaviour was built', () => {
      const fields = { status: 'implemented', agreed: '{ on: 2026-12-06, how: individual, where: chat, timing: after }', untested_reason: '乱数は検査できない' };
      assert.deepEqual(rules(record(fields)), []);
    });

    it('rejects an agreement whose way or place is unknown', () => {
      assert.deepEqual(rules(record({ status: 'agreed', agreed: '{ on: 2026-12-06, how: 個別, where: slack, timing: before }' })), ['agreed', 'agreed']);
    });

    it('rejects an agreement on a record still proposed or discussed', () => {
      assert.deepEqual(rules(record({ status: 'discussing', agreed: '{ on: 2026-12-06, how: bulk, where: board, timing: before }' })), ['agreed-too-early']);
    });

    it('requires the option chosen when the case needed a choice', () => {
      const body = BODY.replace('## 確かめ方', '## 比べた案\n\n- 案 A\n\n## 確かめ方');
      const agreed = record({ assessment: 'needs-choice', status: 'agreed', agreed: '{ on: 2026-12-06, how: individual, where: chat, timing: before }' }, body);
      assert.deepEqual(rules(agreed), ['chose']);
      assert.deepEqual(rules(agreed.replace('timing: before }', 'timing: before, chose: 案 A }')), []);
    });
  });

  describe('tests', () => {
    it('requires an implemented record to name its tests or why it has none', () => {
      assert.deepEqual(rules(record({ status: 'implemented', agreed: '{ on: 2026-12-06, how: bulk, where: board, timing: before }' })), ['tests-missing']);
    });

    it('accepts tests that exist, named by file, describe and test', () => {
      const fields = { status: 'implemented', agreed: '{ on: 2026-12-06, how: bulk, where: board, timing: before }', tests: "['packages/core/src/a.test.ts › reuse › rejects it']" };
      assert.deepEqual(rules(record(fields)), []);
    });

    it('rejects a test whose file or block does not exist', () => {
      assert.deepEqual(rules(record({ tests: "['packages/core/src/a.test.ts › reuse › accepts it', 'packages/core/src/b.test.ts › x']" })), ['test-not-found', 'test-not-found']);
    });

    it('rejects a test left unquoted, which YAML reads as a mapping', () => {
      assert.deepEqual(rules(record({ tests: '\n  - packages/core/src/a.test.ts › reuse: token › rejects it' })), ['test-not-found']);
    });

    it('rejects a conformance module that tests/conformance does not run', () => {
      assert.deepEqual(rules(record({ conformance: '[oidcc-codereuse, oidcc-code-reuse]' })), ['conformance']);
    });
  });

  describe('headings', () => {
    it('requires 比べた案 when the case needed a choice', () => {
      assert.deepEqual(rules(record({ assessment: 'needs-choice' })), ['headings']);
    });

    it('rejects headings out of order', () => {
      assert.deepEqual(rules(record({}, BODY.replace('## したこと', '## 経緯の前').replace('## 経緯\n', '## したこと\n'))), ['headings']);
    });

    it('requires a case to start with why to read it and what to judge', () => {
      assert.deepEqual(rules(record({}, BODY.replace(BRIEF, ''))), ['headings']);
      assert.deepEqual(rules(record({}, BODY.replace('## 判断してほしいこと', '## 確認'))), ['headings']);
    });
  });

  describe('quotations', () => {
    it('accepts a quotation that runs across a page break', () => {
      const body = BODY.replace('— RFC 9999 §1', '— RFC 9999 §2').replace('The server MUST\n> deny the request.', 'A token is a string representing an authorization issued to the client.');
      assert.deepEqual(rules(record({ specs: '[RFC 9999 §2]' }, body)), []);
    });

    it('accepts a quotation from an OpenID Foundation spec that runs across a page break', () => {
      const context = { ...CONTEXT, specText: (file) => (file === 'openid-connect-core-1_0.txt' ? OIDF : undefined) };
      const body = BODY.replace('— RFC 9999 §1', '— OIDC Core 1.0 §6.3.3').replace(
        'The server MUST\n> deny the request.',
        'If the same parameter exists both in the Request Object and the OAuth\n> Authorization Request parameters, the parameter in the Request Object is used.',
      );
      assert.deepEqual(rules(record({ specs: '[OIDC Core 1.0 §6.3.3]' }, body), context), []);
    });

    it('accepts a quotation from the section of a Markdown copy, numbered by the depth of its headings', () => {
      const context = { ...CONTEXT, specText: (file) => (file === 'fapi-security-profile-2_0-final.md' ? MMARK : undefined) };
      const body = BODY.replace('— RFC 9999 §1', '— FAPI 2.0 Security Profile §2.1.1').replace(
        'The server MUST\n> deny the request.',
        'shall only accept its issuer identifier value as a string in the `aud` claim\n> received in client authentication assertions;',
      );
      assert.deepEqual(rules(record({ specs: '[FAPI 2.0 Security Profile §2.1.1]' }, body), context), []);
      const elsewhere = body.replaceAll('§2.1.1', '§2.1.2');
      assert.deepEqual(rules(record({ specs: '[FAPI 2.0 Security Profile §2.1.2]' }, elsewhere), context), ['quote-not-in-spec']);
    });

    it('accepts a quotation that names the subsection holding it', () => {
      const body = BODY.replace('— RFC 9999 §1', '— RFC 9999 §2.1').replace('The server MUST\n> deny the request.', 'Refresh tokens are long-lived.');
      assert.deepEqual(rules(record({ specs: '[RFC 9999 §2.1]' }, body)), []);
    });

    it('rejects a quotation that names a section above the one holding it, so the link goes to the words', () => {
      const body = BODY.replace('— RFC 9999 §1', '— RFC 9999 §2').replace('The server MUST\n> deny the request.', 'Refresh tokens are long-lived.');
      const violations = lintLedger([{ path: WORK_PATH, source: work() }, { path: PLAN_PATH, source: plan() }, { path: PATH, source: record({ specs: '[RFC 9999 §2]' }, body) }], CONTEXT);
      assert.deepEqual(violations.map(({ rule }) => rule), ['quote-not-in-spec']);
      assert.match(violations[0].message, /RFC 9999 §2\.1/);
    });

    it('rejects a quotation that is in the spec but not in the section named', () => {
      const moved = record({ specs: '[RFC 9999 §3]' }, BODY.replace('— RFC 9999 §1', '— RFC 9999 §3'));
      const violations = lintLedger([{ path: WORK_PATH, source: work() }, { path: PLAN_PATH, source: plan() }, { path: PATH, source: moved }], CONTEXT);
      assert.deepEqual(violations.map(({ rule }) => rule), ['quote-not-in-spec']);
      assert.match(violations[0].message, /in RFC 9999 §1, not in the text of §3/);
    });

    it('rejects a quotation whose words differ from the spec', () => {
      assert.deepEqual(rules(record({}, BODY.replace('MUST', 'SHOULD'))), ['quote-not-in-spec']);
    });

    it('rejects a quotation without a source, or from a spec not listed', () => {
      assert.deepEqual(rules(record({}, BODY.replace('>\n> — RFC 9999 §1', ''))), ['quote-source', 'spec-not-quoted']);
      assert.deepEqual(rules(record({}, BODY.replace('— RFC 9999 §1', '— RFC 9999 §2'))), ['quote-source', 'spec-not-quoted']);
    });

    it('rejects a spec listed but never quoted', () => {
      assert.deepEqual(rules(record({ specs: '[RFC 9999 §1, RFC 9999 §3]' })), ['spec-not-quoted']);
    });

    it('rejects a quotation from a spec the repository keeps no copy of', () => {
      const body = BODY.replace('— RFC 9999 §1', '— OIDC Core 1.0 §3.1.3.2');
      assert.deepEqual(rules(record({ specs: '[OIDC Core 1.0 §3.1.3.2]' }, body)), ['spec-copy-missing']);
      const unnamed = BODY.replace('— RFC 9999 §1', '— OAuth 2.1 §4.1.2');
      assert.deepEqual(rules(record({ specs: '[OAuth 2.1 §4.1.2]' }, unnamed)), ['spec-copy-missing']);
    });

    it('requires each spec of a case to name a section', () => {
      assert.deepEqual(rules(record({ specs: '[RFC 9999]' }, BODY.replace('— RFC 9999 §1', '— RFC 9999'))), ['specs', 'quote-source']);
    });
  });

  describe('the words of a spec on every page', () => {
    const QUOTE = '> The server MUST deny the request.\n>\n> — RFC 9999 §1';

    it('checks a quotation outside the rationale word for word, in a work, a plan or a case', () => {
      const background = (quote) => WORK_BODY.replace('漏れた認可コードで、トークンを取らせないため。', `漏れた認可コードで、トークンを取らせないため。\n\n${quote}`);
      assert.deepEqual(workRules(work({}, background(QUOTE))), []);
      assert.deepEqual(workRules(work({}, background(QUOTE.replace('deny', 'refuse')))), ['quote-not-in-spec']);
      assert.deepEqual(workRules(work({}, background('> The server MUST deny the request.'))), ['quote-source']);
      assert.deepEqual(planRules(plan({}, PLAN_BODY.replace('core が拒否する。', `core が拒否する。\n\n${QUOTE.replace('§1', '§3')}`))), ['quote-not-in-spec']);
      assert.deepEqual(rules(record({}, BODY.replace('拒否する。\n', `拒否する。\n\n${QUOTE}\n`))), []);
    });

    it('leaves the words of a person under ## 合意 as they are', () => {
      assert.deepEqual(workRules(work({}, WORK_BODY.replace('人の確認はまだです。', '> この形でよい。'))), []);
    });

    it('rejects text that names a section of a spec without a quotation of it on the page', () => {
      const named = WORK_BODY.replace('漏れた認可コードで、トークンを取らせないため。', 'RFC 9999 §1 が拒否を定めている。');
      assert.deepEqual(workRules(work({}, named)), ['spec-not-shown']);
      assert.deepEqual(workRules(work({}, named.replace('定めている。', `定めている。\n\n${QUOTE}`))), []);
      assert.deepEqual(workRules(work({}, named.replace('RFC 9999 §1', '§1'))), ['spec-not-shown']);
      assert.deepEqual(workRules(work({}, named.replace('RFC 9999 §1', 'RFC 9999 §2').replace('定めている。', `定めている。\n\n${QUOTE.replace('The server MUST deny the request.', 'Refresh tokens are long-lived.').replace('§1', '§2.1')}`))), []);
    });

    it('rejects text that says how strongly a spec requires something without the clause that says it', () => {
      const strength = WORK_BODY.replace('漏れた認可コードで、トークンを取らせないため。', '仕様は拒否を MUST で定めている。');
      assert.deepEqual(workRules(work({}, strength)), ['spec-not-shown']);
      assert.deepEqual(workRules(work({}, strength.replace('定めている。', `定めている。\n\n${QUOTE}`))), []);
      assert.deepEqual(workRules(work({}, strength.replace('MUST', 'SHOULD').replace('定めている。', `定めている。\n\n${QUOTE}`))), ['spec-not-shown']);
    });

    it('leaves code, the history and the targets of links alone', () => {
      const elsewhere = WORK_BODY
        .replace('漏れた認可コードで、トークンを取らせないため。', '漏れた認可コードで、トークンを取らせないため（`RFC 9999 §1 MUST`）。\n\n```ts title="a.ts"\n// RFC 9999 §2 SHOULD\n```\n\n[認可コード](https://example.com/#§3)を見る。')
        .replace('- 足した。', '- RFC 9999 §3 の MUST を足した。');
      assert.deepEqual(workRules(work({}, elsewhere)), []);
    });
  });

  describe('rationale', () => {
    it('requires the rationale to say what is implemented and what had to be decided, before the first clause', () => {
      assert.deepEqual(rules(record({}, BODY.replace(`${LEAD}\n\n`, ''))), ['rationale-lead']);
    });

    it('requires a paragraph above a quotation that says why the clause is quoted', () => {
      assert.deepEqual(rules(record({}, BODY.replace(`${WHY}\n\n`, ''))), ['quote-unexplained']);
      assert.deepEqual(rules(record({}, BODY.replace(WHY, '拒否するかどうかを定めている。'))), ['quote-unexplained']);
    });

    it('requires a paragraph below a quotation that says what the clause decides', () => {
      assert.deepEqual(rules(record({}, BODY.replace(`${WHAT}\n\n`, ''))), ['quote-unexplained']);
    });

    it('rejects two quotations with nothing said between them', () => {
      const second = '> Keep secrets secret.\n>\n> — RFC 9999 §3';
      const body = BODY.replace(`\n${WHAT}`, `\n${second}\n\n${WHAT}`);
      assert.deepEqual(rules(record({ specs: '[RFC 9999 §1, RFC 9999 §3]' }, body)), ['quote-unexplained', 'quote-unexplained']);
      const explained = BODY.replace(`\n${WHAT}`, `\n${WHAT}\n\n${WHY}\n\n${second}\n\n${WHAT}`);
      assert.deepEqual(rules(record({ specs: '[RFC 9999 §1, RFC 9999 §3]' }, explained)), []);
    });

    it('accepts explanations of several lines', () => {
      assert.deepEqual(rules(record({}, BODY.replace(WHY, `${WHY}\n続きの行。`).replace(WHAT, `${WHAT}\n続きの行。`))), []);
    });
  });

  it('rejects a case that still has a TODO left by ledger:case', () => {
    assert.deepEqual(rules(record({}, BODY.replace('拒否する。', 'TODO: OP が何をするかを書く。'))), ['todo']);
  });
});

describe('reading a spec copy', () => {
  it('names the copy of an RFC by its number, and of another spec by the list in specs.mjs', () => {
    assert.equal(specFileOf('RFC 6749'), 'rfc6749.txt');
    assert.equal(specFileOf('OIDC Core 1.0'), 'openid-connect-core-1_0.txt');
    assert.equal(specFileOf('FAPI 2.0 Security Profile'), 'fapi-security-profile-2_0-final.md');
    assert.equal(specFileOf('JARM'), 'oauth-v2-jarm.txt');
    assert.equal(specFileOf('OAuth 2.1'), undefined);
  });

  it('drops the page footer and header', () => {
    const lines = specLines(RFC);
    assert.ok(!lines.some((line) => line.includes('[Page 1]') || line.startsWith('RFC 9999')));
    assert.ok(lines[0].startsWith('Internet Engineering Task Force'));
  });

  it('drops the running header of an OpenID Foundation spec, which every page after the first starts with', () => {
    const lines = specLines(OIDF);
    assert.ok(!lines.some((line) => line.includes('[Page') || line.includes('Example Spec 1.0')));
    assert.ok(lines[0].startsWith('Final'));
    assert.ok(lines.includes('   A page of its own.'));
  });

  it('finds the sections whose own text holds the words, without their subsections', () => {
    const lines = specLines(RFC);
    assert.deepEqual(sectionsHolding(lines, normalize('Refresh tokens are long-lived.')), ['2.1']);
    assert.doesNotMatch(ownSectionText(lines, '2'), /Refresh tokens/);
    assert.deepEqual(sectionsHolding(lines, 'nowhere'), []);
  });

  it('takes a section up to the next section of the same or a higher level', () => {
    const text = sectionText(specLines(RFC), '2');
    assert.match(text, /Refresh tokens/);
    assert.doesNotMatch(text, /Keep secrets/);
    assert.equal(sectionText(specLines(RFC), '4'), undefined);
  });

  it('numbers the headings of a Markdown copy by their depth, from {mainmatter} on', () => {
    const lines = MMARK.split('\n');
    const numbers = markdownHeadingNumbers(lines);
    const numbered = lines.map((line, at) => [numbers[at], line]).filter(([number]) => number !== undefined);
    assert.deepEqual(numbered, [
      ['1', '# Scope'],
      ['2', '# Profile'],
      ['2.1', '## Requirements for authorization servers'],
      ['2.1.1', '### General requirements'],
      ['2.1.2', '### Authorization endpoint flows'],
      ['2.2', '## Requirements for clients'],
      ['A', '# Acknowledgements'],
    ]);
  });

  it('takes a section of a Markdown copy up to the next heading of the same or a higher level', () => {
    const { lines, numbers } = specSections('example.md', MMARK);
    const text = sectionText(lines, '2.1', numbers);
    assert.match(text, /sender-constrained/);
    assert.match(text, /shall require PKCE/);
    assert.doesNotMatch(text, /Clients shall use PKCE/);
    assert.equal(sectionText(lines, '3', numbers), undefined);
  });

  it('finds the section of a Markdown copy whose own text holds the words', () => {
    const { lines, numbers } = specSections('example.md', MMARK);
    assert.deepEqual(sectionsHolding(lines, normalize('shall only issue sender-constrained access tokens;'), numbers), ['2.1.1']);
    assert.doesNotMatch(ownSectionText(lines, '2.1', numbers), /sender-constrained/);
    assert.equal(ownSectionText(lines, '3', numbers), undefined);
  });

  it('reads a plain-text copy by the numbers its headings carry', () => {
    const { lines, numbers } = specSections('rfc9999.txt', RFC);
    assert.match(sectionText(lines, '2.1', numbers), /Refresh tokens/);
  });

  it('compares words regardless of line breaks', () => {
    assert.equal(normalize('a  b\n   c'), 'a b c');
    assert.equal(normalize('client-\n   side'), 'client-side');
  });
});

describe('lintRepository', () => {
  it('finds no violation in the ledger of the repository, which has works with plans and cases', () => {
    const { records, works, plans, cases, violations } = lintRepository(REPOSITORY_ROOT);
    assert.ok(works > 0);
    assert.ok(plans >= works);
    assert.ok(cases > 0);
    assert.equal(records, works + plans + cases);
    assert.deepEqual(violations, []);
  });
});
