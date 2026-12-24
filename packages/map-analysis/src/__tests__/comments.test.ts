import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readRevision } from '../analyze.js';
import { Comments, commentFilesOf, commentsPathOf, notesOverlay, sourcePathsOf, workingTreeComments, type CommentsReader } from '../comments.js';
import type { AnalysisRoot, RootPlace } from '../roots.js';
import { rootPlaces, type ExtractionDefinition } from '../roots.js';
import { nodesOf } from '../tree.js';
import { joinLines } from './helpers.js';

/** A reader of the comments file as the CLI gives one (packages/cli/src/extract/comments.ts), small enough for the tests: Japanese first. */
const READER: CommentsReader = {
  language: 'ja',
  indexOf(text) {
    const notes = new Map<string, string>();
    const docs = new Map<string, Map<string, string>>();
    for (const entry of JSON.parse(text) as Array<{ id: string; ja?: string; en?: string }>) {
      const words = entry.ja ?? entry.en ?? '';
      const at = entry.id.lastIndexOf('#');
      if (at === -1) notes.set(entry.id, words);
      else docs.set(entry.id.slice(0, at), (docs.get(entry.id.slice(0, at)) ?? new Map<string, string>()).set(entry.id.slice(at + 1), words));
    }
    return {
      notes,
      files: () => [...docs.keys()],
      docsOf: (file) => docs.get(file),
      fileOf(files) {
        const taken = new Map<string, string>();
        for (const file of files) for (const [name, words] of docs.get(file) ?? []) if (!taken.has(name)) taken.set(name, words);
        return { docs: taken, notes };
      },
    };
  },
  withNotes: (source, notes) => source.replace(/^([ \t]*)\/\/ \[\^([\w.-]+)\]$/gm, (line, indent: string, id: string) => (notes.has(id) ? `${indent}// ${notes.get(id)}` : line)),
  noteIdsOf: (source) => [...source.matchAll(/^[ \t]*\/\/ \[\^([\w.-]+)\]$/gm)].map((match) => match[1] as string),
};

/** The text of a comments file with these entries. */
function entries(...list: Array<{ id: string; ja?: string; en?: string }>): string {
  return JSON.stringify(list);
}

const ROOTS: RootPlace[] = [
  { name: 'core', directory: 'apps/hono/src/oidc-provider/core', exclude: [] },
  { name: 'hono', directory: 'apps/hono/src', exclude: [] },
  { name: 'nextjs', directory: 'apps/nextjs/src', exclude: [], twins: [{ directory: 'app/_oidc-provider', root: 'hono', path: 'oidc-provider' }] },
  { name: 'plain', directory: 'packages/plain/src', exclude: [] },
];

describe('commentsPathOf', () => {
  it('should name the comments file of a definition from the root of the repository, and none without one', () => {
    expect(commentsPathOf({ comments: '../../comments.json' })).toBe('comments.json');
    expect(commentsPathOf({ comments: '../../docs/comments.json' }, 'packages/cli')).toBe('docs/comments.json');
    expect(commentsPathOf({})).toBe(undefined);
  });
});

describe('commentFilesOf', () => {
  it('should name a module by its root', () => {
    expect(commentFilesOf(ROOTS, 'core', 'client-auth.ts')).toEqual(['core:client-auth.ts']);
    expect(commentFilesOf(ROOTS, 'hono', 'oidc-provider/app.ts')).toEqual(['hono:oidc-provider/app.ts']);
    expect(commentFilesOf(ROOTS, 'nextjs', 'app/token/route.ts')).toEqual(['nextjs:app/token/route.ts']);
  });

  it('should name the twin of a module of a twin directory after it, by the root that holds the twin', () => {
    expect(commentFilesOf(ROOTS, 'nextjs', 'app/_oidc-provider/steps/define.ts')).toEqual(['nextjs:app/_oidc-provider/steps/define.ts', 'hono:oidc-provider/steps/define.ts']);
    expect(commentFilesOf(ROOTS, 'nextjs', 'app/_oidc-provider/core/pkce.ts')).toEqual(['nextjs:app/_oidc-provider/core/pkce.ts', 'core:pkce.ts']);
  });
});

describe('rootPlaces', () => {
  it('should read the twins of extract.json from the root of the repository', () => {
    const definition: ExtractionDefinition = {
      comments: '../../comments.json',
      sources: {
        hono: { directory: '../../apps/hono/src', include: ['oidc-provider'], exclude: [] },
        nextjs: { directory: '../../apps/nextjs/src', include: ['app'], exclude: [], twins: { 'app/_oidc-provider': { source: 'hono', path: 'oidc-provider' } } },
      },
      libraries: { core: { directory: '../../apps/hono/src/oidc-provider/core', exclude: [] } },
      frameworks: {},
    };
    const places = rootPlaces(definition, 'packages/cli');
    expect(places.map(({ name, directory, twins }) => ({ name, directory, twins }))).toEqual([
      { name: 'core', directory: 'apps/hono/src/oidc-provider/core', twins: undefined },
      { name: 'hono', directory: 'apps/hono/src', twins: undefined },
      { name: 'nextjs', directory: 'apps/nextjs/src', twins: [{ directory: 'app/_oidc-provider', root: 'hono', path: 'oidc-provider' }] },
    ]);
  });
});

describe('Comments', () => {
  const TEXT = entries(
    { id: 'hono:oidc-provider/steps/define.ts#Store.find', en: 'Find the record.' },
    { id: 'hono:oidc-provider/steps/define.ts#Store.save', ja: 'Hono の言葉。' },
    { id: 'nextjs:app/_oidc-provider/steps/define.ts#Store.save', ja: 'Next.js の言葉。' },
    { id: 'define.1', ja: 'Hono の言葉。', en: 'The words of Hono.' },
  );
  const comments = () => new Comments(ROOTS, READER, TEXT);

  it('should put the words of the notes in place of their markers, on the same lines', () => {
    const text = 'export function f() {\n  // [^define.1]\n  g();\n  // [^define.2]\n  h();\n}\n';
    expect(comments().withNotes('hono', 'oidc-provider/steps/define.ts', text)).toBe('export function f() {\n  // Hono の言葉。\n  g();\n  // [^define.2]\n  h();\n}\n');
  });

  it('should give a note to every module that names it', () => {
    expect(comments().withNotes('nextjs', 'app/_oidc-provider/steps/define.ts', '// [^define.1]\ng();\n')).toBe('// Hono の言葉。\ng();\n');
    expect(comments().withNotes('plain', 'a.ts', '// [^define.1]\ng();\n')).toBe('// Hono の言葉。\ng();\n');
  });

  it('should leave a text without markers, and every text of a revision without a comments file', () => {
    expect(comments().withNotes('hono', 'oidc-provider/steps/define.ts', 'g();\n')).toBe('g();\n');
    const none = new Comments(ROOTS, READER, undefined);
    expect(none.withNotes('hono', 'oidc-provider/steps/define.ts', '// [^define.1]\ng();\n')).toBe('// [^define.1]\ng();\n');
    expect(none.docOf('hono', 'oidc-provider/steps/define.ts', 'Store.find')).toBeUndefined();
    expect(none.of('hono', 'oidc-provider/steps/define.ts')).toBeUndefined();
  });

  it('should give the words of a member, those of its twin for a module of a twin directory without its own, and none without any', () => {
    expect(comments().docOf('hono', 'oidc-provider/steps/define.ts', 'Store.find')).toBe('Find the record.');
    expect(comments().docOf('nextjs', 'app/_oidc-provider/steps/define.ts', 'Store.find')).toBe('Find the record.');
    expect(comments().docOf('hono', 'oidc-provider/steps/define.ts', 'Store.save')).toBe('Hono の言葉。');
    expect(comments().docOf('nextjs', 'app/_oidc-provider/steps/define.ts', 'Store.save')).toBe('Next.js の言葉。');
    expect(comments().docOf('hono', 'oidc-provider/steps/define.ts', 'Store.remove')).toBeUndefined();
    expect(comments().docOf('hono', 'oidc-provider/none.ts', 'Store.find')).toBeUndefined();
  });
});

describe('with the files of a repository', () => {
  let directory: string | undefined;
  afterEach(() => {
    if (directory !== undefined) rmSync(directory, { recursive: true, force: true });
    directory = undefined;
  });
  const repository = (files: Record<string, string>): string => {
    directory = mkdtempSync(join(tmpdir(), 'map-analysis-comments-'));
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(directory, path)), { recursive: true });
      writeFileSync(join(directory, path), text);
    }
    return directory;
  };

  describe('sourcePathsOf', () => {
    const FILES = {
      'apps/hono/src/oidc-provider/steps/define.ts': 'export function define() {\n  // [^define.1]\n  g();\n}\n',
      'apps/nextjs/src/app/_oidc-provider/steps/define.ts': 'export function define() {\n  // [^define.1]\n  g();\n}\n',
      'apps/hono/src/oidc-provider/core/pkce.ts': 'export function verify() {\n  // [^core.pkce.1]\n  g();\n}\n',
      'apps/nextjs/src/app/_oidc-provider/core/pkce.ts': 'export function verify() {}\n',
      'apps/nextjs/src/app/token/route.ts': 'export function POST() {}\n',
      'docs/notes.ts': '// [^define.1]\n',
    };
    const BEFORE = [
      { id: 'hono:oidc-provider/steps/define.ts#define', ja: '定義する。' },
      { id: 'define.1', ja: 'g を呼ぶ。', en: 'Call g.' },
      { id: 'core:pkce.ts#verify', ja: '検証する。' },
      { id: 'core.pkce.1', ja: 'g を呼ぶ。' },
      { id: 'nextjs:app/token/route.ts#POST', ja: '応答する。' },
    ];
    const paths = (after: Array<{ id: string; ja?: string; en?: string }>, before: Array<{ id: string; ja?: string; en?: string }> | undefined = BEFORE) =>
      sourcePathsOf(repository(FILES), ROOTS, READER, new Comments(ROOTS, READER, before === undefined ? undefined : entries(...before)), new Comments(ROOTS, READER, entries(...after)));

    it('should name none when the comments file says the same', () => {
      expect(paths(BEFORE)).toEqual([]);
      expect(paths([...BEFORE].reverse())).toEqual([]);
    });

    it('should name the files with a marker of a note that reads otherwise, of the roots alone', () => {
      expect(paths(BEFORE.map((entry) => (entry.id === 'define.1' ? { ...entry, ja: 'g を一度呼ぶ。' } : entry)))).toEqual([
        'apps/hono/src/oidc-provider/steps/define.ts',
        'apps/nextjs/src/app/_oidc-provider/steps/define.ts',
      ]);
      expect(paths(BEFORE.filter((entry) => entry.id !== 'core.pkce.1'))).toEqual(['apps/hono/src/oidc-provider/core/pkce.ts']);
    });

    it('should name none for a change in a language the map is not read in', () => {
      expect(paths(BEFORE.map((entry) => (entry.id === 'define.1' ? { ...entry, en: 'Call g once.' } : entry)))).toEqual([]);
    });

    it('should name the file of a declaration whose words read otherwise, and the file of the twin directory that takes them', () => {
      expect(paths(BEFORE.map((entry) => (entry.id === 'hono:oidc-provider/steps/define.ts#define' ? { ...entry, ja: '手順を定義する。' } : entry)))).toEqual([
        'apps/hono/src/oidc-provider/steps/define.ts',
        'apps/nextjs/src/app/_oidc-provider/steps/define.ts',
      ]);
      expect(paths(BEFORE.map((entry) => (entry.id === 'core:pkce.ts#verify' ? { ...entry, ja: 'PKCE を検証する。' } : entry)))).toEqual([
        'apps/hono/src/oidc-provider/core/pkce.ts',
        'apps/nextjs/src/app/_oidc-provider/core/pkce.ts',
      ]);
      expect(paths([...BEFORE, { id: 'nextjs:app/token/route.ts#GET', ja: '応答する。' }])).toEqual(['apps/nextjs/src/app/token/route.ts']);
    });

    it('should name none when a revision has no comments file: its code carries its comments', () => {
      expect(paths(BEFORE, undefined)).toEqual([]);
    });
  });

  describe('a revision read with its comments file', () => {
    const SOURCE = [
      'export interface Store {',
      '  find(id: string): string | undefined;',
      '}',
      'export function read(store: Store, id: string): string {',
      '  // [^lib.a.1]',
      '  const found = store.find(id);',
      '  // [^lib.a.2]',
      '  if (found === undefined) throw new Error(id);',
      '  return found;',
      '}',
      '',
    ].join('\n');

    it('should read the words of a statement and of a member from the comments file, at the lines of the file on disk', () => {
      const directory = repository({
        'tsconfig.json': JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'bundler', strict: true, noEmit: true, types: [] }, include: ['src/**/*'] }),
        'src/a.ts': SOURCE,
        'comments.json': entries({ id: 'lib:a.ts#Store.find', en: 'Find the record by its id.' }, { id: 'lib.a.1', ja: '記録を探す。' }),
      });
      const roots: AnalysisRoot[] = [{ name: 'lib', directory: 'src', exclude: [], project: '.' }];
      const comments = workingTreeComments(directory, roots, READER, { comments: '../../comments.json' });
      const overlay = notesOverlay(directory, roots, comments);
      expect([...overlay.keys()]).toEqual([join(directory, 'src/a.ts')]);
      expect(overlay.get(join(directory, 'src/a.ts'))?.split('\n')).toHaveLength(SOURCE.split('\n').length);

      const revision = readRevision({
        repository: directory,
        roots,
        files: new Map([['lib', ['a.ts']]]),
        endpoints: [],
        summaryOf: () => undefined,
        stepOf: () => undefined,
        joinLines,
        joinLinesFlat: joinLines,
        overlay,
        comments,
      });
      const noted = [...nodesOf(revision.trees.get('lib:a.ts#read')?.tree.nodes ?? [])].filter((node) => node.from === 'comment');
      // A marker without a note stays a marker: the lint reports it, the map shows it as it is.
      expect(noted.map((node) => node.text)).toEqual(['記録を探す。', '[^lib.a.2]']);
      // The words stand on the line of their marker, so the node keeps the lines of the file on disk.
      expect(noted.map((node) => node.lines)).toEqual([[5, 6], [7, 8]]);
      expect(revision.members.get('lib:a.ts#Store.find')?.summary).toBe('Find the record by its id.');
    });
  });
});
