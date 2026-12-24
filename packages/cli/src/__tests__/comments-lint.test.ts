import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { isTestPath, lintRepositoryComments, lintSourceComments } from '../extract/comments-lint.js';
import { PACKAGE_ROOT, readExtractionDefinition, type ExtractionDefinition } from '../extract/templates.js';

const rules = (source: string, comments?: string) => lintSourceComments({ path: 'src/a.ts', source, ...(comments === undefined ? {} : { comments: { path: 'comments/a.ts.md', text: comments } }) }).map((violation) => violation.rule);

describe('lintSourceComments', () => {
  describe('no-comment', () => {
    it('should report a comment of the code, of any form and at any place', () => {
      expect(rules('// Words.\nconst a = 1;\n')).toEqual(['no-comment']);
      expect(rules('/** A JSDoc. */\nexport function f(): void {}\n')).toEqual(['no-comment']);
      expect(rules('const a = 1; // trailing\n')).toEqual(['no-comment']);
      expect(rules('const a = f(/* inline */ 1);\n')).toEqual(['no-comment']);
      expect(rules('const view = <div>{/* in JSX */}</div>;\n')).toEqual(['no-comment']);
    });

    it('should accept the marker of a step and a note marker alone on their line', () => {
      expect(rules("  // [parse-request] リクエストを解析する — RFC 6749 §3.2\n  parse();\n")).toEqual([]);
      expect(rules('  // [authenticate] (feature: mtls) 認証する\n  authenticate();\n')).toEqual([]);
      expect(rules('  // [^1]\n  parse();\n', '[^1]: Words.\n')).toEqual([]);
    });

    it('should report a marker that follows code on its line', () => {
      expect(rules('parse(); // [parse-request] Parse\n')).toEqual(['no-comment']);
      expect(rules('parse(); // [^1]\n', '')).toEqual(['no-comment']);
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
    it('should report a marker whose note the comments file does not define', () => {
      expect(rules('// [^1]\nparse();\n', '')).toEqual(['note-undefined']);
      expect(rules('// [^1]\nparse();\n', '[^1]:\n')).toEqual(['note-undefined']);
      expect(rules('// [^1]\nparse();\n')).toEqual(['note-undefined']);
    });

    it('should report a marker written twice, and a note no marker names or defined twice', () => {
      expect(rules('// [^1]\nparse();\n// [^1]\nparse();\n', '[^1]: Words.\n')).toEqual(['note-repeated']);
      expect(rules('parse();\n', '[^1]: Words.\n')).toEqual(['note-unused']);
      expect(rules('// [^1]\nparse();\n', '[^1]: Words.\n[^1]: Again.\n')).toEqual(['note-twice']);
    });
  });

  describe('the sections', () => {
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

    it('should accept a section named after a function, a constant or a member of a type', () => {
      const comments = ['verify', 'endpoint', 'Resolver.find', 'Resolver.name', 'Store.evict', 'Dependencies.resolver', 'Options.ttl'].map((name) => `## ${name}\n\nWords.\n`).join('\n');
      expect(rules(source, comments)).toEqual([]);
    });

    it('should report a section that names nothing the file declares, or written twice', () => {
      expect(rules(source, '## missing\n\nWords.\n')).toEqual(['section-unknown']);
      expect(rules(source, '## Resolver.missing\n\nWords.\n')).toEqual(['section-unknown']);
      expect(rules(source, '## Missing.find\n\nWords.\n')).toEqual(['section-unknown']);
      expect(rules(source, '## Options.find\n\nWords.\n')).toEqual(['section-unknown']);
      expect(rules(source, '## verify\n\nWords.\n\n## verify\n\nAgain.\n')).toEqual(['section-twice']);
    });

    it('should name the comments file and the line of what it reports there', () => {
      const [violation] = lintSourceComments({ path: 'src/a.ts', source, comments: { path: 'comments/a.ts.md', text: '## verify\n\nWords.\n\n## missing\n' } });
      expect(violation).toMatchObject({ path: 'comments/a.ts.md', line: 5, rule: 'section-unknown' });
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

  /** A repository with a CLI package at packages/cli and two sources, the second a twin of the first under shared/. */
  const repository = (files: Record<string, string>) => {
    directory = mkdtempSync(join(tmpdir(), 'comments-lint-'));
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(directory, path)), { recursive: true });
      writeFileSync(join(directory, path), text);
    }
    const definition: ExtractionDefinition = {
      sources: {
        one: { directory: '../../one/src', comments: '../../one/comments', include: ['shared'], exclude: ['\\.test\\.ts$'] },
        two: { directory: '../../two/src', comments: '../../two/comments', twins: { 'app/shared': { source: 'one', path: 'shared' } }, include: ['app'], exclude: ['\\.test\\.ts$'] },
      },
      frameworks: {},
    };
    return lintRepositoryComments(definition, join(directory, 'packages/cli'), directory).map((violation) => `${violation.path}:${violation.line}: ${violation.rule}`);
  };

  const code = 'export function f(): void {\n  // [^1]\n  g();\n}\n';
  const words = '## f\n\nDo it.\n\n[^1]: Call g.\n';

  it('should accept a file with its comments file, and its twin without one', () => {
    expect(repository({ 'one/src/shared/a.ts': code, 'one/comments/shared/a.ts.md': words, 'two/src/app/shared/a.ts': code })).toEqual([]);
  });

  it('should report a comments file of a twin that says the same, and accept one that says something else', () => {
    expect(repository({ 'one/src/shared/a.ts': code, 'one/comments/shared/a.ts.md': words, 'two/src/app/shared/a.ts': code, 'two/comments/app/shared/a.ts.md': words })).toEqual(['two/comments/app/shared/a.ts.md:1: comments-same-as-twin']);
    expect(repository({ 'one/src/shared/a.ts': code, 'one/comments/shared/a.ts.md': words, 'two/src/app/shared/a.ts': code, 'two/comments/app/shared/a.ts.md': words.replace('Do it.', 'Do it here.') })).toEqual([]);
  });

  it('should check a twin against the comments file it takes', () => {
    expect(repository({ 'one/src/shared/a.ts': code, 'one/comments/shared/a.ts.md': words, 'two/src/app/shared/a.ts': 'export function h(): void {}\n' })).toEqual([
      'one/comments/shared/a.ts.md:1: section-unknown',
      'one/comments/shared/a.ts.md:5: note-unused',
    ]);
  });

  it('should report a comments file without its source file', () => {
    expect(repository({ 'one/src/shared/a.ts': 'export const a = 1;\n', 'one/comments/shared/gone.ts.md': words })).toEqual(['one/comments/shared/gone.ts.md:1: comments-orphan']);
  });

  it('should read every file of the directory of a source, the tests apart', () => {
    expect(repository({ 'one/src/server.ts': '// Words.\nexport const a = 1;\n', 'one/src/shared/a.test.ts': '// Words of a test.\n', 'one/src/shared/b.ts': 'export const b = 1; // words\n' })).toEqual([
      'one/src/server.ts:1: no-comment',
      'one/src/shared/b.ts:1: no-comment',
    ]);
  });

  it('should find nothing in the repository', () => {
    expect(lintRepositoryComments(readExtractionDefinition(), PACKAGE_ROOT, join(PACKAGE_ROOT, '../..'))).toEqual([]);
  });
});
