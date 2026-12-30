import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { commentsCoverage, isTestPath, lintRepositoryComments, lintSourceComments } from '../extract/comments-lint.js';
import { PACKAGE_ROOT, readExtractionDefinition, type ExtractionDefinition } from '../extract/templates.js';

const rules = (source: string, notes: string[] = []) => lintSourceComments({ path: 'src/a.ts', source, notes: new Set(notes), home: 'comments.json' }).map((violation) => violation.rule);

describe('lintSourceComments', () => {
  describe('no-comment', () => {
    it('should report a comment of the code, of any form and at any place', () => {
      expect(rules('// Words.\nconst a = 1;\n')).toEqual(['no-comment']);
      expect(rules('/** A JSDoc. */\nexport function f(): void {}\n')).toEqual(['no-comment']);
      expect(rules('const a = 1; // trailing\n')).toEqual(['no-comment']);
      expect(rules('const a = f(/* inline */ 1);\n')).toEqual(['no-comment']);
      expect(rules('const view = <div>{/* in JSX */}</div>;\n')).toEqual(['no-comment']);
    });

    it('should accept a note marker alone on its line', () => {
      expect(rules('  // [^token.parse.1]\n  parse();\n', ['token.parse.1'])).toEqual([]);
    });

    it('should report the heading of a step, which its code tells', () => {
      expect(rules('  // [parse-request] リクエストを解析する — RFC 6749 §3.2\n  parse();\n')).toEqual(['no-comment']);
      expect(rules('  // [authenticate] (feature: mtls) 認証する\n  authenticate();\n')).toEqual(['no-comment']);
    });

    it('should report a note marker that follows code on its line', () => {
      expect(rules('parse(); // [^token.parse.1]\n', ['token.parse.1'])).toEqual(['no-comment']);
    });

    it('should accept the directives of the tools', () => {
      expect(rules('// eslint-disable-next-line @typescript-eslint/no-explicit-any\nexport function f(a: any): void {}\n')).toEqual([]);
      expect(rules('// @ts-expect-error the type is wrong on purpose\nconst a: number = "1";\n')).toEqual([]);
      expect(rules('/** @jsxImportSource hono/jsx */\nexport const a = 1;\n')).toEqual([]);
      expect(rules("const m = await import(/* webpackIgnore: true */ './a.js');\n")).toEqual([]);
      expect(rules('/// <reference types="node" />\n')).toEqual([]);
    });

    it('should not take the text of a string, a template or a regular expression for a comment', () => {
      expect(rules("const a = 'http://example.com'; const b = `// ${a} /* x */`; const c = /\\/\\/[^/]*/;\n")).toEqual([]);
      expect(rules('const view = <a href="https://example.com">{\'https://example.com\'}</a>;\n')).toEqual([]);
    });

    it('should take two slashes in the text of JSX for a comment, as the tokens of the catalog do', () => {
      expect(rules('const view = <a href="https://example.com">https://example.com</a>;\n')).toEqual(['no-comment']);
    });
  });

  describe('the notes', () => {
    it('should report a marker whose note the comments file does not have', () => {
      expect(rules('// [^token.parse.1]\nparse();\n')).toEqual(['note-undefined']);
      expect(rules('// [^token.parse.1]\nparse();\n', ['token.parse.2'])).toEqual(['note-undefined']);
      expect(lintSourceComments({ path: 'src/a.ts', source: '// [^token.parse.1]\nparse();\n' }).map((violation) => violation.rule)).toEqual(['note-undefined']);
    });

    it('should accept a note named by more than one marker', () => {
      expect(rules('// [^token.parse.1]\nparse();\n// [^token.parse.1]\nparse();\n', ['token.parse.1'])).toEqual([]);
    });

    it('should say which entry to add, and where', () => {
      const [violation] = lintSourceComments({ path: 'src/a.ts', source: 'parse();\n  // [^token.parse.1]\nparse();\n', notes: new Set(), home: 'comments.json' });
      expect(violation).toMatchObject({ path: 'src/a.ts', line: 2, rule: 'note-undefined' });
      expect(violation?.message).toContain('{ "id": "token.parse.1", "ja": "words" }');
    });
  });
});

describe('isTestPath', () => {
  it('should tell the tests and their helpers, whose comments stay', () => {
    expect(isTestPath('apps/hono/src/oidc-provider/core/client-auth.test.ts')).toBe(true);
    expect(isTestPath('apps/hono/src/oidc-provider/core/test-helpers.ts')).toBe(true);
    expect(isTestPath('apps/hono/src/test-support/app.ts')).toBe(true);
    expect(isTestPath('apps/hono/src/oidc-provider/core/client-auth.ts')).toBe(false);
  });
});

describe('lintRepositoryComments', () => {
  let directory: string | undefined;
  afterEach(() => {
    if (directory !== undefined) rmSync(directory, { recursive: true, force: true });
    directory = undefined;
  });

  /** A repository with a CLI package at packages/cli, a library inside the first of two sources, and the second source a twin of the first under shared/. */
  const definition: ExtractionDefinition = {
    comments: '../../comments.json',
    sources: {
      one: { directory: '../../one/src', include: ['shared'], exclude: ['\\.test\\.ts$'] },
      two: { directory: '../../two/src', twins: { 'app/shared': { source: 'one', path: 'shared' } }, include: ['app'], exclude: ['\\.test\\.ts$'] },
    },
    libraries: { lib: { directory: '../../one/src/shared/lib', exclude: ['\\.test\\.ts$'] } },
    frameworks: {},
  };
  const write = (files: Record<string, string>, comments?: unknown) => {
    directory = mkdtempSync(join(tmpdir(), 'comments-lint-'));
    for (const [path, text] of Object.entries({ ...files, ...(comments === undefined ? {} : { 'comments.json': typeof comments === 'string' ? comments : `${JSON.stringify(comments, null, 2)}\n` }) })) {
      mkdirSync(dirname(join(directory, path)), { recursive: true });
      writeFileSync(join(directory, path), text);
    }
    return directory;
  };
  const repository = (files: Record<string, string>, comments?: unknown) => {
    const root = write(files, comments);
    return lintRepositoryComments(definition, join(root, 'packages/cli'), root).map((violation) => `${violation.path}:${violation.line}: ${violation.rule}`);
  };

  const code = 'export function f(): void {\n  // [^shared.a.1]\n  g();\n}\n';
  const words = [
    { id: 'one:shared/a.ts#f', ja: 'それをする。' },
    { id: 'shared.a.1', ja: 'g を呼ぶ。', en: 'Call g.' },
  ];

  it('should accept a file with its entries, and its twin without any', () => {
    expect(repository({ 'one/src/shared/a.ts': code, 'two/src/app/shared/a.ts': code }, words)).toEqual([]);
  });

  it('should report an entry of a twin that says the same, and accept one that says something else', () => {
    const files = { 'one/src/shared/a.ts': code, 'two/src/app/shared/a.ts': code };
    expect(repository(files, [...words, { id: 'two:app/shared/a.ts#f', ja: 'それをする。' }])).toEqual(['comments.json:12: comment-same-as-twin']);
    expect(repository(files, [...words, { id: 'two:app/shared/a.ts#f', ja: 'ここでそれをする。' }])).toEqual([]);
    expect(repository(files, [...words, { id: 'two:app/shared/a.ts#f', ja: 'それをする。', en: 'Do it.' }])).toEqual([]);
  });

  it('should report a marker of a note the comments file does not have, and a note no marker names', () => {
    expect(repository({ 'one/src/shared/a.ts': code }, [words[0]])).toEqual(['one/src/shared/a.ts:2: note-undefined']);
    expect(repository({ 'one/src/shared/a.ts': 'export function f(): void {}\n' }, words)).toEqual(['comments.json:7: note-unused']);
    expect(repository({ 'one/src/shared/a.ts': code })).toEqual(['one/src/shared/a.ts:2: note-undefined']);
  });

  it('should accept a note a marker of another file names', () => {
    expect(repository({ 'one/src/shared/a.ts': 'export function f(): void {}\n', 'two/src/app/other.ts': code.replace('function f', 'function h') }, [...words, { id: 'two:app/other.ts#h', ja: 'それをする。' }])).toEqual([]);
  });

  describe('the entry of a declaration', () => {
    const source = [
      'export async function verify(): Promise<void> {}',
      'export const endpoint = defineEndpoint({});',
      'export interface Resolver {',
      '  find(id: string): string;',
      '  readonly name?: string;',
      '}',
      'export class Store',
      '  implements Resolver',
      '{',
      '  private evict(): void {}',
      '}',
      "declare module './dependencies.js' {",
      '  interface Dependencies {',
      '    resolver: Resolver;',
      '  }',
      '}',
      'export type Options = {',
      '  ttl: number;',
      '};',
      '',
    ].join('\n');
    const entries = (...names: string[]) => names.map((name) => ({ id: `one:shared/a.ts#${name}`, ja: '言葉。' }));

    it('should accept an entry named after a function, a constant or a member of a type', () => {
      expect(repository({ 'one/src/shared/a.ts': source }, entries('verify', 'endpoint', 'Resolver.find', 'Resolver.name', 'Store.evict', 'Dependencies.resolver', 'Options.ttl'))).toEqual([]);
    });

    it('should report an entry that names nothing the file declares', () => {
      expect(repository({ 'one/src/shared/a.ts': source }, entries('verify', 'missing', 'Resolver.missing', 'Missing.find', 'Options.find'))).toEqual([
        'comments.json:7: comment-unknown',
        'comments.json:11: comment-unknown',
        'comments.json:15: comment-unknown',
        'comments.json:19: comment-unknown',
      ]);
    });

    it('should report an entry without its source file, of a root extract.json does not have, or of a test', () => {
      expect(
        repository({ 'one/src/shared/a.ts': source, 'one/src/shared/a.test.ts': 'export function check(): void {}\n' }, [
          { id: 'one:shared/gone.ts#verify', ja: '言葉。' },
          { id: 'three:a.ts#verify', ja: '言葉。' },
          { id: 'one:shared/a.test.ts#check', ja: '言葉。' },
        ]),
      ).toEqual(['comments.json:3: comment-orphan', 'comments.json:7: comment-orphan', 'comments.json:11: comment-orphan']);
    });

    it('should name a file of a library inside a source by the library', () => {
      const files = { 'one/src/shared/lib/b.ts': 'export function hash(): void {}\n' };
      expect(repository(files, [{ id: 'lib:b.ts#hash', ja: '言葉。' }])).toEqual([]);
      const root = write(files, [{ id: 'one:shared/lib/b.ts#hash', ja: '言葉。' }]);
      const [violation] = lintRepositoryComments(definition, join(root, 'packages/cli'), root);
      expect(violation).toMatchObject({ path: 'comments.json', line: 3, rule: 'comment-orphan' });
      expect(violation?.message).toContain('write lib:b.ts#hash');
    });
  });

  describe('the comments file', () => {
    it('should report a file that is not JSON', () => {
      expect(repository({ 'one/src/shared/a.ts': 'export const a = 1;\n' }, '[{')).toEqual(['comments.json:1: comments-invalid']);
    });

    it('should report the entries it cannot read, at their lines', () => {
      expect(
        repository({ 'one/src/shared/a.ts': code }, [
          ...words,
          { id: 'shared.a.1', ja: 'もう一度。' },
          { id: 'one:shared/a.ts#g' },
          { ja: 'id が無い。' },
        ]),
      ).toEqual(['comments.json:1: entry-invalid', 'comments.json:7: id-twice', 'comments.json:16: words-missing']);
    });
  });

  it('should read every file of the directory of a source, the tests apart', () => {
    expect(repository({ 'one/src/server.ts': '// Words.\nexport const a = 1;\n', 'one/src/shared/a.test.ts': '// Words of a test.\n', 'one/src/shared/b.ts': 'export const b = 1; // words\n' }, [])).toEqual([
      'one/src/server.ts:1: no-comment',
      'one/src/shared/b.ts:1: no-comment',
    ]);
  });

  it('should count the entries written in each language', () => {
    const root = write({}, words);
    const coverage = commentsCoverage(definition, join(root, 'packages/cli'));
    expect(coverage).toEqual({ entries: 2, missing: { ja: [], en: ['one:shared/a.ts#f'] } });
    expect(commentsCoverage({ ...definition, comments: '../../none.json' }, join(root, 'packages/cli'))).toBe(undefined);
  });

  it('should find nothing in the repository', () => {
    expect(lintRepositoryComments(readExtractionDefinition(), PACKAGE_ROOT, join(PACKAGE_ROOT, '../..'))).toEqual([]);
  });
});
