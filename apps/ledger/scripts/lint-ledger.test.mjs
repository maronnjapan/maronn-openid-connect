import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { lintLedger, lintRepository, markdownHeadingNumbers, namedUnder, normalize, repositoryPathOf, saysWhatWasBuilt, sectionText, specFileOf, specLines, specSections } from './lint-ledger.mjs';

const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const WORK_PATH = 'apps/ledger/src/content/docs/code-reuse/index.md';
const PATH = 'apps/ledger/src/content/docs/code-reuse/code-used-twice.md';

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

/** The files of the repository the records name: a test, the two modules it tests, and their directory. */
const FILES = {
  'packages/core/src/a.test.ts': "describe('reuse', () => { it('rejects it', () => {}) })",
  'packages/core/src/a.ts': 'export function rejectReusedCode() {}\n',
  'packages/core/src/b.ts': 'export function revokeTokensOfGrant() {}\n',
};
const DIRECTORIES = ['packages/core/src'];

const CONTEXT = {
  exists: (file) => file in FILES || DIRECTORIES.includes(file),
  fileText: (file) => FILES[file],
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
  return source({ title: '認可コードが 2 回使われたとき', status: 'proposed', assessment: 'spec-defined', specs: '[RFC 9999 §1]', ...fields }, body);
}

/** A work whose front matter fields are replaced or removed (undefined) by the given ones. */
function work(fields = {}, body = WORK_BODY) {
  return source({ title: '使用済みの認可コードを拒否する', status: 'proposed', started: '2026-12-06', ...fields }, body);
}

/** The link of the plan of the work to its case. */
const PLAN_LINK = '[認可コードが 2 回使われたとき](./code-used-twice/)';

const WORK_BODY = `## したこと

使用済みの認可コードを拒否する。

## 背景

漏れた認可コードで、トークンを取らせないため。

## 実装の計画

1. core が、使用済みの認可コードを拒否する。${PLAN_LINK}

## 実装

\`packages/core/src/a.ts\` の \`rejectReusedCode()\` が、使用済みの認可コードを拒否する。

## 合意

人の確認はまだです。

## 経緯

- 足した。
`;

const BODY = `## したこと

拒否する。

## 根拠

> The server MUST
> deny the request.
>
> — RFC 9999 §1

## 実装

\`packages/core/src/a.ts\` の \`rejectReusedCode()\` が拒否する。

## 確かめ方

テスト。

## 合意

まだ合意していない。

## 経緯

- 足した。
`;

/** The rules a case breaks, given its source; it stands beside a work that breaks none. */
function rules(caseSource, context = CONTEXT, path = PATH) {
  return lintLedger([{ path: WORK_PATH, source: work() }, { path, source: caseSource }], context).map(({ rule }) => rule);
}

/** The rules a work breaks, given its source; it has one case, which breaks none. */
function workRules(workSource) {
  return lintLedger([{ path: WORK_PATH, source: workSource }, { path: PATH, source: record() }], CONTEXT).map(({ rule }) => rule);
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

  describe('works', () => {
    it('accepts a work that plans its case', () => {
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

    it('rejects the fields of a case on a work', () => {
      assert.deepEqual(workRules(work({ assessment: 'spec-defined', specs: '[RFC 9999 §1]' })), ['unknown-field', 'unknown-field']);
    });

    it('requires the headings of a work, in order', () => {
      assert.deepEqual(workRules(work({}, WORK_BODY.replace('## 背景', '## 根拠'))), ['headings']);
      assert.deepEqual(workRules(work({}, BODY)), ['headings', 'case-not-planned']);
    });

    it('requires the plan to link every case of the work', () => {
      const elsewhere = WORK_BODY.replace(PLAN_LINK, '').replace('- 足した。', '- [ケース](./code-used-twice/) を足した。');
      assert.deepEqual(workRules(work({}, elsewhere)), ['case-not-planned']);
      assert.deepEqual(workRules(work({}, WORK_BODY.replace('./code-used-twice/', 'code-used-twice/#したこと'))), []);
      assert.deepEqual(workRules(work({}, WORK_BODY.replace('./code-used-twice/', '../code-reuse/code-used-twice/'))), ['case-not-planned']);
    });

    it('accepts a work with no case yet', () => {
      assert.deepEqual(lintLedger([{ path: WORK_PATH, source: work({}, WORK_BODY.replace(PLAN_LINK, '')) }], CONTEXT), []);
    });

    it('rejects a work that still has a TODO left by ledger:work', () => {
      assert.deepEqual(workRules(work({}, WORK_BODY.replace('使用済みの認可コードを拒否する。', 'TODO: 大枠で何をするかを書く。'))), ['todo']);
    });
  });

  describe('layout', () => {
    it('rejects a case without the record of its work', () => {
      assert.deepEqual(lintLedger([{ path: PATH, source: record() }], CONTEXT).map(({ rule }) => rule), ['work-missing']);
    });

    it('rejects a record that is neither a work nor a case beside one', () => {
      const nested = 'apps/ledger/src/content/docs/code-reuse/token/code-used-twice.md';
      assert.deepEqual(rules(record(), CONTEXT, nested), ['layout']);
    });

    it('rejects a name that is not lower-case words joined by hyphens', () => {
      const named = 'apps/ledger/src/content/docs/code-reuse/Code_Used_Twice.md';
      assert.deepEqual(rules(record(), CONTEXT, named), ['case-not-planned', 'name']);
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
      const body = BODY.replace('## 実装', '## 比べた案\n\n- 案 A\n\n## 実装');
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
      const body = BODY.replace('## 実装', '## 比べた案\n\n- 案 A\n\n## 実装');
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

    it('accepts a quotation from a subsection of the section named', () => {
      const body = BODY.replace('— RFC 9999 §1', '— RFC 9999 §2').replace('The server MUST\n> deny the request.', 'Refresh tokens are long-lived.');
      assert.deepEqual(rules(record({ specs: '[RFC 9999 §2]' }, body)), []);
    });

    it('rejects a quotation that is in the spec but not in the section named', () => {
      const moved = record({ specs: '[RFC 9999 §3]' }, BODY.replace('— RFC 9999 §1', '— RFC 9999 §3'));
      const violations = lintLedger([{ path: WORK_PATH, source: work() }, { path: PATH, source: moved }], CONTEXT);
      assert.deepEqual(violations.map(({ rule }) => rule), ['quote-not-in-spec']);
      assert.match(violations[0].message, /not in §3/);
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
      const unnamed = BODY.replace('— RFC 9999 §1', '— JARM §2.3');
      assert.deepEqual(rules(record({ specs: '[JARM §2.3]' }, unnamed)), ['spec-copy-missing']);
    });
  });

  describe('implementation', () => {
    const IMPLEMENTED = { status: 'implemented', tests: "['packages/core/src/a.test.ts › reuse › rejects it']" };
    const WRITTEN = '`packages/core/src/a.ts` の `rejectReusedCode()` が拒否する。';
    /** The rules an implemented case breaks when ## 実装 says the given text. */
    const implementationRules = (text) => rules(record(IMPLEMENTED, BODY.replace(WRITTEN, text)));

    it('accepts an implemented case that names the file and the function that do it', () => {
      assert.deepEqual(implementationRules(WRITTEN), []);
    });

    it('requires an implemented record to say what was built in place of the words of the template', () => {
      assert.deepEqual(implementationRules('まだ実装していません。'), ['implementation-missing']);
      assert.deepEqual(implementationRules(`まだ実装していません。${WRITTEN}`), ['implementation-missing']);
      assert.deepEqual(workRules(work({ status: 'implemented' }, WORK_BODY.replace(/`packages[^\n]+/, 'まだ実装していません。'))), ['implementation-missing']);
    });

    it('requires an implemented record to name a file or a directory of the repository', () => {
      assert.deepEqual(implementationRules('core の関数が拒否する。'), ['implementation-missing']);
      assert.deepEqual(implementationRules('`a.ts` の関数が拒否する。'), ['implementation-missing']);
      assert.deepEqual(implementationRules('`packages/core/src` の関数が拒否する。'), []);
    });

    it('lets a record that is not built yet keep the words of the template, or say what is built so far', () => {
      assert.deepEqual(rules(record({}, BODY.replace(WRITTEN, 'まだ実装していません。'))), []);
      assert.deepEqual(rules(record({}, BODY.replace(WRITTEN, '`packages/core/src/gone.ts` に置く予定。'))), []);
    });

    it('requires the heading on every record, built or not', () => {
      assert.deepEqual(rules(record({}, BODY.replace(`## 実装\n\n${WRITTEN}\n\n`, ''))), ['headings']);
      assert.deepEqual(rules(record(IMPLEMENTED, BODY.replace(`## 実装\n\n${WRITTEN}\n\n`, ''))), ['headings']);
    });

    it('rejects a path that is not in the repository', () => {
      assert.deepEqual(implementationRules(`${WRITTEN}\n\`packages/core/src/gone.ts\` も変えた。`), ['implementation-file-not-found']);
      assert.deepEqual(implementationRules('`packages/core/src/gone.ts` が拒否する。'), ['implementation-file-not-found', 'implementation-missing']);
    });

    it('rejects a function that is not in the file its line names', () => {
      assert.deepEqual(implementationRules('`packages/core/src/a.ts` の `rejectUsedCode()` が拒否する。'), ['implementation-function-not-found']);
      assert.deepEqual(implementationRules(`${WRITTEN}\n\`packages/core/src/b.ts\` の \`rejectReusedCode()\` が失効させる。`), ['implementation-function-not-found']);
    });

    it('looks for a function on a line without a file in every file the section names', () => {
      assert.deepEqual(implementationRules(`${WRITTEN}\n\n- \`packages/core/src/b.ts\`\n- 失効は \`revokeTokensOfGrant()\` がする。`), []);
      assert.deepEqual(implementationRules(`${WRITTEN}\n\n失効は \`revokeTokens()\` がする。`), ['implementation-function-not-found']);
    });

    it('takes a function on a line that names several files as found when one of them has it', () => {
      assert.deepEqual(implementationRules('`packages/core/src/a.ts`（と `packages/core/src/b.ts`）の `revokeTokensOfGrant()` が失効させる。'), []);
    });

    it('looks for a function beside a directory in the files the section names', () => {
      assert.deepEqual(implementationRules('`packages/core/src` の `rejectReusedCode()` が拒否する。'), ['implementation-function-not-found']);
      assert.deepEqual(implementationRules(`${WRITTEN}\n\`packages/core/src\` の \`rejectReusedCode()\` が拒否する。`), []);
    });

    it('reads no path and no function inside a code fence', () => {
      assert.deepEqual(implementationRules(`${WRITTEN}\n\n\`\`\`ts\nconst gone = \`packages/core/src/gone.ts\`; \`gone()\`\n\`\`\``), []);
    });

    it('reports the line of what it does not find', () => {
      const violations = lintLedger(
        [{ path: WORK_PATH, source: work() }, { path: PATH, source: record(IMPLEMENTED, BODY.replace(WRITTEN, `${WRITTEN}\n\`packages/core/src/gone.ts\` も変えた。`)) }],
        CONTEXT,
      );
      const source = record(IMPLEMENTED, BODY).split('\n');
      assert.deepEqual(violations.map(({ line, message }) => ({ line, message })), [
        { line: source.indexOf(WRITTEN) + 2, message: '"packages/core/src/gone.ts" under ## 実装 is not a file or a directory of the repository' },
      ]);
    });
  });

  it('rejects a case that still has a TODO left by ledger:case', () => {
    assert.deepEqual(rules(record({}, BODY.replace('拒否する。', 'TODO: OP が何をするかを書く。'))), ['todo']);
  });
});

describe('reading a spec copy', () => {
  it('names the copy of an RFC by its number, and of another spec by SPEC_FILES', () => {
    assert.equal(specFileOf('RFC 6749'), 'rfc6749.txt');
    assert.equal(specFileOf('OIDC Core 1.0'), 'openid-connect-core-1_0.txt');
    assert.equal(specFileOf('FAPI 2.0 Security Profile'), 'fapi-security-profile-2_0-final.md');
    assert.equal(specFileOf('JARM'), undefined);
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

  it('reads a plain-text copy by the numbers its headings carry', () => {
    const { lines, numbers } = specSections('rfc9999.txt', RFC);
    assert.match(sectionText(lines, '2.1', numbers), /Refresh tokens/);
  });

  it('compares words regardless of line breaks', () => {
    assert.equal(normalize('a  b\n   c'), 'a b c');
    assert.equal(normalize('client-\n   side'), 'client-side');
  });
});

describe('reading ## 実装', () => {
  it('takes a code span as a path when it starts with a top-level directory of the repository', () => {
    assert.equal(repositoryPathOf('apps/hono/src/a.ts'), 'apps/hono/src/a.ts');
    assert.equal(repositoryPathOf('./packages/core/src/'), 'packages/core/src');
    assert.equal(repositoryPathOf('.github/scripts/map-job.mjs'), '.github/scripts/map-job.mjs');
  });

  it('takes a file name, a top-level directory alone, a placeholder or a pattern for no path', () => {
    assert.equal(repositoryPathOf('a.ts'), undefined);
    assert.equal(repositoryPathOf('features/mtls/request.ts'), undefined);
    assert.equal(repositoryPathOf('packages'), undefined);
    assert.equal(repositoryPathOf('apps/hono/src/<name>.ts'), undefined);
    assert.equal(repositoryPathOf('apps/*/src/a.ts'), undefined);
    assert.equal(repositoryPathOf('apps/hono/src/{a,b}.ts'), undefined);
    assert.equal(repositoryPathOf('pnpm run lint apps/hono'), undefined);
  });

  it('names the paths and the functions of each line of a section', () => {
    const section = { line: 10, lines: ['', '`apps/hono/src/a.ts` の `issue()` と `revoke()`。', '文章だけの行。', '`config.issuer` と `issue(x)` は関数の名前ではない。', '- `revoke()`'] };
    assert.deepEqual(namedUnder(section), [
      { line: 12, paths: ['apps/hono/src/a.ts'], functions: ['issue', 'revoke'] },
      { line: 15, paths: [], functions: ['revoke'] },
    ]);
  });

  it('says whether a body says what was built', () => {
    const body = (text) => `## したこと\n\nする。\n\n## 実装\n\n${text}\n\n## 確かめ方\n\nテスト。\n`;
    assert.equal(saysWhatWasBuilt(body('`apps/hono/src/a.ts` の `issue()` が発行する。')), true);
    assert.equal(saysWhatWasBuilt(body('まだ実装していません。')), false);
    assert.equal(saysWhatWasBuilt(body('まだ実装していません。`apps/hono/src/a.ts` に置く。')), false);
    assert.equal(saysWhatWasBuilt(body('`issue()` が発行する。')), false);
    assert.equal(saysWhatWasBuilt('## したこと\n\nする。\n'), false);
  });
});

describe('lintRepository', () => {
  it('finds no violation in the ledger of the repository, which has works with cases', () => {
    const { records, works, violations } = lintRepository(REPOSITORY_ROOT);
    assert.ok(works > 0);
    assert.ok(records > works);
    assert.deepEqual(violations, []);
  });
});
