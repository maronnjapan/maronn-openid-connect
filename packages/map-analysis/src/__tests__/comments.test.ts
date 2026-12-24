import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readRevision } from '../analyze.js';
import { Comments, commentsPathsOf, notesOverlay, sourcePathsOf, workingTreeComments, type CommentsReader } from '../comments.js';
import type { AnalysisRoot, RootPlace } from '../roots.js';
import { rootPlaces, type ExtractionDefinition } from '../roots.js';
import { nodesOf } from '../tree.js';
import { joinLines } from './helpers.js';

/** A reader of comments files as the CLI gives one (packages/cli/src/extract/comments.ts), small enough for the tests. */
const READER: CommentsReader = {
  commentsPathOf: (path) => `${path}.md`,
  parseComments(text) {
    const docs = new Map<string, string>();
    const notes = new Map<string, string>();
    let section: string | undefined;
    for (const line of text.split('\n')) {
      const heading = /^## (\S+)$/.exec(line);
      const note = /^\[\^([\w-]+)\]: (.*)$/.exec(line);
      if (heading !== null) {
        section = heading[1] as string;
        docs.set(section, '');
      } else if (note !== null) notes.set(note[1] as string, note[2] as string);
      else if (section !== undefined) docs.set(section, `${docs.get(section)}\n${line}`.trim());
    }
    return { docs, notes };
  },
  withNotes: (source, notes) => source.replace(/^([ \t]*)\/\/ \[\^([\w-]+)\]$/gm, (line, indent: string, id: string) => (notes.has(id) ? `${indent}// ${notes.get(id)}` : line)),
};

const ROOTS: RootPlace[] = [
  { name: 'core', directory: 'apps/hono/src/oidc-provider/core', exclude: [], comments: 'apps/hono/comments/oidc-provider/core' },
  { name: 'hono', directory: 'apps/hono/src', exclude: [], comments: 'apps/hono/comments' },
  { name: 'nextjs', directory: 'apps/nextjs/src', exclude: [], comments: 'apps/nextjs/comments', twins: [{ directory: 'app/_oidc-provider', root: 'hono', path: 'oidc-provider' }] },
  { name: 'plain', directory: 'packages/plain/src', exclude: [] },
];

describe('commentsPathsOf', () => {
  it('should name the comments file of a module under the comments directory of its root', () => {
    expect(commentsPathsOf(ROOTS, READER, 'core', 'client-auth.ts')).toEqual(['apps/hono/comments/oidc-provider/core/client-auth.ts.md']);
    expect(commentsPathsOf(ROOTS, READER, 'hono', 'oidc-provider/app.ts')).toEqual(['apps/hono/comments/oidc-provider/app.ts.md']);
  });

  it('should name the one of the twin after the own one of a module of a twin directory, and only the own one elsewhere', () => {
    expect(commentsPathsOf(ROOTS, READER, 'nextjs', 'app/_oidc-provider/steps/define.ts')).toEqual([
      'apps/nextjs/comments/app/_oidc-provider/steps/define.ts.md',
      'apps/hono/comments/oidc-provider/steps/define.ts.md',
    ]);
    expect(commentsPathsOf(ROOTS, READER, 'nextjs', 'app/token/route.ts')).toEqual(['apps/nextjs/comments/app/token/route.ts.md']);
  });

  it('should name none for a root without comments files or a root it does not know', () => {
    expect(commentsPathsOf(ROOTS, READER, 'plain', 'a.ts')).toEqual([]);
    expect(commentsPathsOf(ROOTS, READER, 'unknown', 'a.ts')).toEqual([]);
  });
});

describe('sourcePathsOf', () => {
  it('should name the source file a comments file is named after, and the file of the twin directory that takes it', () => {
    expect(sourcePathsOf(ROOTS, READER, 'apps/hono/comments/oidc-provider/steps/define.ts.md')).toEqual([
      'apps/hono/src/oidc-provider/steps/define.ts',
      'apps/nextjs/src/app/_oidc-provider/steps/define.ts',
    ]);
    expect(sourcePathsOf(ROOTS, READER, 'apps/nextjs/comments/app/token/route.ts.md')).toEqual(['apps/nextjs/src/app/token/route.ts']);
  });

  it('should name a file of a library inside a source once, and the twin of its path in the source', () => {
    expect(sourcePathsOf(ROOTS, READER, 'apps/hono/comments/oidc-provider/core/client-auth.ts.md')).toEqual([
      'apps/hono/src/oidc-provider/core/client-auth.ts',
      'apps/nextjs/src/app/_oidc-provider/core/client-auth.ts',
    ]);
  });

  it('should name none for a file that is no comments file of a root', () => {
    expect(sourcePathsOf(ROOTS, READER, 'apps/hono/src/oidc-provider/app.ts')).toEqual([]);
    expect(sourcePathsOf(ROOTS, READER, 'apps/hono/comments/README.txt')).toEqual([]);
    expect(sourcePathsOf(ROOTS, READER, 'docs/notes.ts.md')).toEqual([]);
  });
});

describe('rootPlaces', () => {
  it('should read the comments directories and the twins of extract.json from the root of the repository', () => {
    const definition: ExtractionDefinition = {
      sources: {
        hono: { directory: '../../apps/hono/src', include: ['oidc-provider'], exclude: [], comments: '../../apps/hono/comments' },
        nextjs: { directory: '../../apps/nextjs/src', include: ['app'], exclude: [], comments: '../../apps/nextjs/comments', twins: { 'app/_oidc-provider': { source: 'hono', path: 'oidc-provider' } } },
      },
      libraries: { core: { directory: '../../apps/hono/src/oidc-provider/core', exclude: [], comments: '../../apps/hono/comments/oidc-provider/core' } },
      frameworks: {},
    };
    const places = rootPlaces(definition, 'packages/cli');
    expect(places.map(({ name, comments, twins }) => ({ name, comments, twins }))).toEqual([
      { name: 'core', comments: 'apps/hono/comments/oidc-provider/core', twins: undefined },
      { name: 'hono', comments: 'apps/hono/comments', twins: undefined },
      { name: 'nextjs', comments: 'apps/nextjs/comments', twins: [{ directory: 'app/_oidc-provider', root: 'hono', path: 'oidc-provider' }] },
    ]);
  });
});

describe('Comments', () => {
  const files: Record<string, string> = {
    'apps/hono/comments/oidc-provider/steps/define.ts.md': '## Store.find\nFind the record.\n[^1]: Hono の言葉。',
    'apps/nextjs/comments/app/_oidc-provider/own.ts.md': '[^1]: Next.js の言葉。',
    'apps/hono/comments/oidc-provider/own.ts.md': '[^1]: Hono の言葉。',
  };
  const comments = () => new Comments(ROOTS, READER, (path) => files[path]);

  it('should put the words of the notes in place of their markers, on the same lines', () => {
    const text = 'export function f() {\n  // [^1]\n  g();\n  // [^2]\n  h();\n}\n';
    expect(comments().withNotes('hono', 'oidc-provider/steps/define.ts', text)).toBe('export function f() {\n  // Hono の言葉。\n  g();\n  // [^2]\n  h();\n}\n');
  });

  it('should give a module of a twin directory the words of its twin, and its own where it has a comments file', () => {
    expect(comments().withNotes('nextjs', 'app/_oidc-provider/steps/define.ts', '// [^1]\ng();\n')).toBe('// Hono の言葉。\ng();\n');
    expect(comments().withNotes('nextjs', 'app/_oidc-provider/own.ts', '// [^1]\ng();\n')).toBe('// Next.js の言葉。\ng();\n');
  });

  it('should leave the text of a module without a comments file, and a text without markers', () => {
    expect(comments().withNotes('hono', 'oidc-provider/none.ts', '// [^1]\ng();\n')).toBe('// [^1]\ng();\n');
    expect(comments().withNotes('plain', 'a.ts', '// [^1]\ng();\n')).toBe('// [^1]\ng();\n');
    expect(comments().withNotes('hono', 'oidc-provider/steps/define.ts', 'g();\n')).toBe('g();\n');
  });

  it('should give the text of the section of a member, and none without it', () => {
    expect(comments().docOf('hono', 'oidc-provider/steps/define.ts', 'Store.find')).toBe('Find the record.');
    expect(comments().docOf('nextjs', 'app/_oidc-provider/steps/define.ts', 'Store.find')).toBe('Find the record.');
    expect(comments().docOf('hono', 'oidc-provider/steps/define.ts', 'Store.save')).toBeUndefined();
    expect(comments().docOf('hono', 'oidc-provider/none.ts', 'Store.find')).toBeUndefined();
  });
});

describe('a revision read with its comments files', () => {
  let directory: string | undefined;
  afterEach(() => {
    if (directory !== undefined) rmSync(directory, { recursive: true, force: true });
    directory = undefined;
  });

  const SOURCE = [
    'export interface Store {',
    '  find(id: string): string | undefined;',
    '}',
    'export function read(store: Store, id: string): string {',
    '  // [^1]',
    '  const found = store.find(id);',
    '  // [^2]',
    '  if (found === undefined) throw new Error(id);',
    '  return found;',
    '}',
    '',
  ].join('\n');

  it('should read the words of a statement and of a member from the comments file, at the lines of the file on disk', () => {
    directory = mkdtempSync(join(tmpdir(), 'map-analysis-comments-'));
    const write = (path: string, text: string) => {
      mkdirSync(dirname(join(directory as string, path)), { recursive: true });
      writeFileSync(join(directory as string, path), text);
    };
    write('tsconfig.json', JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'bundler', strict: true, noEmit: true, types: [] }, include: ['src/**/*'] }));
    write('src/a.ts', SOURCE);
    write('comments/a.ts.md', '## Store.find\nFind the record by its id.\n[^1]: 記録を探す。');
    const roots: AnalysisRoot[] = [{ name: 'lib', directory: 'src', exclude: [], project: '.', comments: 'comments' }];
    const comments = workingTreeComments(directory, roots, READER);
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
    expect(noted.map((node) => node.text)).toEqual(['記録を探す。', '[^2]']);
    // The words stand on the line of their marker, so the node keeps the lines of the file on disk.
    expect(noted.map((node) => node.lines)).toEqual([[5, 6], [7, 8]]);
    expect(revision.members.get('lib:a.ts#Store.find')?.summary).toBe('Find the record by its id.');
  });
});
