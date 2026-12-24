import { describe, expect, it } from 'vitest';
import {
  CommentIndex,
  declarationIdOf,
  declarationOf,
  firstParagraphOf,
  isNoteId,
  jsDocOf,
  languageOf,
  noteMarkersOf,
  parseComments,
  withNotes,
  withoutComments,
  withoutNoteMarkers,
  wordsOf,
  type CommentFile,
} from '../extract/comments.js';
import { analyzeFunctions, type FunctionRoot } from '../extract/functions.js';
import { buildSourceCatalog, readEndpointMeta } from '../extract/meta.js';
import { extractProvider } from '../generate.js';
import { commentFileOf, commentFilesOf, readCommentIndex, readExtractionDefinition, readFunctionRoots, readSourceComments, readSourceFiles, twinOf, type ExtractionDefinition } from '../extract/templates.js';

const COMMENTS = JSON.stringify([
  {
    id: 'core:a.ts#verifyClient',
    ja: ['クライアントを検証する。', '', '二つめの段落を、', '二行に書く。', '', '@spec RFC 6749 §2.3', '@throws {TokenError} invalid_client'],
    en: ['Verify the client.', '', 'The second paragraph,', 'on two lines.', '', '@spec RFC 6749 §2.3', '@throws {TokenError} invalid_client'],
  },
  { id: 'core.a.1', ja: '最初のノート。', en: 'The first note.' },
  { id: 'core.a.lookup', ja: '登録されたクライアントを探す。' },
  { id: 'core:a.ts#ClientResolver.findClient', en: 'Find the client by its id.' },
]);

/** The comments one file takes, from the words of its declarations. */
function commentsOf(docs: Record<string, string>): CommentFile {
  return { docs: new Map(Object.entries(docs)), notes: new Map() };
}

describe('languageOf', () => {
  it('should read Japanese without a name, and the language a name names', () => {
    expect(languageOf(undefined)).toBe('ja');
    expect(languageOf('')).toBe('ja');
    expect(languageOf('ja')).toBe('ja');
    expect(languageOf('en')).toBe('en');
  });

  it('should refuse a name that is no language of the comments file', () => {
    expect(() => languageOf('fr')).toThrow('COMMENTS_LANG is "fr": the comments are written in ja and en');
  });
});

describe('the ids', () => {
  it('should tell the id of a note from the id of a declaration', () => {
    expect(isNoteId('token.authenticate-client.1')).toBe(true);
    expect(isNoteId('core:a.ts#verifyClient')).toBe(false);
    expect(isNoteId('.hidden')).toBe(false);
    expect(declarationOf('core:a.ts#verifyClient')).toEqual({ file: 'core:a.ts', name: 'verifyClient' });
    expect(declarationOf('nextjs:app/(token)/token/route.ts#ClientResolver.findClient')).toEqual({ file: 'nextjs:app/(token)/token/route.ts', name: 'ClientResolver.findClient' });
    expect(declarationOf('token.authenticate-client.1')).toBe(undefined);
    expect(declarationIdOf('core:a.ts', 'verifyClient')).toBe('core:a.ts#verifyClient');
  });
});

describe('parseComments', () => {
  it('should read the words of each entry in each language, the lines of an array joined', () => {
    const store = parseComments(COMMENTS);
    expect(store.problems).toEqual([]);
    expect([...store.comments.keys()]).toEqual(['core:a.ts#verifyClient', 'core.a.1', 'core.a.lookup', 'core:a.ts#ClientResolver.findClient']);
    expect(store.comments.get('core:a.ts#verifyClient')?.words.en).toBe('Verify the client.\n\nThe second paragraph,\non two lines.\n\n@spec RFC 6749 §2.3\n@throws {TokenError} invalid_client');
    expect(store.comments.get('core.a.lookup')?.words).toEqual({ ja: '登録されたクライアントを探す。' });
  });

  it('should read an empty array as no comment', () => {
    expect(parseComments('[]').comments.size).toBe(0);
  });

  it('should refuse a text that is not JSON, or not an array', () => {
    expect(() => parseComments('{')).toThrow(SyntaxError);
    expect(() => parseComments('{"id": "a"}')).toThrow('the comments file is not an array of entries');
  });

  it('should leave out and report an entry it cannot read', () => {
    const store = parseComments(
      JSON.stringify([
        'words',
        { ja: 'No id.' },
        { id: 'has space', ja: 'x' },
        { id: 'a.1', ja: 'One.' },
        { id: 'a.1', ja: 'Again.' },
        { id: 'a.2' },
        { id: 'a.3', ja: '  ' },
        { id: 'a.4', ja: 'x', jp: 'y' },
        { id: 'a.5', ja: 3 },
      ]),
    );
    expect(store.problems.map((problem) => [problem.index, problem.rule])).toEqual([
      [0, 'entry-invalid'],
      [1, 'entry-invalid'],
      [2, 'id-invalid'],
      [4, 'id-twice'],
      [5, 'words-missing'],
      [6, 'words-missing'],
      [7, 'entry-invalid'],
      [8, 'entry-invalid'],
      [8, 'words-missing'],
    ]);
    expect([...store.comments.keys()]).toEqual(['a.1', 'a.4']);
    expect(store.comments.get('a.1')?.words.ja).toBe('One.');
  });

  it('should report a note written on more than one line', () => {
    const store = parseComments(JSON.stringify([{ id: 'a.1', ja: ['One,', 'two.'] }]));
    expect(store.problems.map((problem) => problem.rule)).toEqual(['note-lines']);
  });
});

describe('wordsOf', () => {
  const store = parseComments(COMMENTS);

  it('should give the words in the language asked for', () => {
    expect(wordsOf(store.comments.get('core.a.1'), 'ja')).toBe('最初のノート。');
    expect(wordsOf(store.comments.get('core.a.1'), 'en')).toBe('The first note.');
  });

  it('should give the words of an entry that is not written in the language in a language it is written in', () => {
    expect(wordsOf(store.comments.get('core.a.lookup'), 'en')).toBe('登録されたクライアントを探す。');
    expect(wordsOf(store.comments.get('core:a.ts#ClientResolver.findClient'), 'ja')).toBe('Find the client by its id.');
    expect(wordsOf(undefined, 'ja')).toBe(undefined);
  });
});

describe('CommentIndex', () => {
  const store = parseComments(COMMENTS);

  it('should give the notes by id and the words of the declarations by file and name, in its language', () => {
    const english = new CommentIndex(store, 'en');
    expect([...english.notes]).toEqual([
      ['core.a.1', 'The first note.'],
      ['core.a.lookup', '登録されたクライアントを探す。'],
    ]);
    expect(english.files()).toEqual(['core:a.ts']);
    expect(english.docsOf('core:a.ts')?.get('ClientResolver.findClient')).toBe('Find the client by its id.');
    expect(english.docsOf('core:b.ts')).toBe(undefined);
    const japanese = new CommentIndex(store, 'ja');
    expect(japanese.notes.get('core.a.1')).toBe('最初のノート。');
    expect(japanese.docsOf('core:a.ts')?.get('verifyClient')?.split('\n')[0]).toBe('クライアントを検証する。');
  });

  it('should give a file the words of its own declarations first, then those of its twin, name by name', () => {
    const index = new CommentIndex(
      parseComments(
        JSON.stringify([
          { id: 'hono:x.ts#shared', ja: 'Hono の言葉。' },
          { id: 'hono:x.ts#both', ja: 'Hono の言葉。' },
          { id: 'nextjs:app/x.ts#both', ja: 'Next.js の言葉。' },
          { id: 'n.1', ja: 'ノート。' },
        ]),
      ),
      'ja',
    );
    const file = index.fileOf(['nextjs:app/x.ts', 'hono:x.ts']);
    expect([...file.docs]).toEqual([
      ['both', 'Next.js の言葉。'],
      ['shared', 'Hono の言葉。'],
    ]);
    expect(file.notes.get('n.1')).toBe('ノート。');
    expect(index.fileOf(['hono:y.ts']).docs.size).toBe(0);
  });
});

describe('jsDocOf', () => {
  it('should write one line as a one-line block and several as a block of lines', () => {
    expect(jsDocOf('Verify the client.')).toBe('/** Verify the client. */');
    expect(jsDocOf('Verify.\n\n@spec RFC 6749 §2.3')).toBe('/**\n * Verify.\n *\n * @spec RFC 6749 §2.3\n */');
  });

  it('should give nothing for a declaration without a text', () => {
    expect(jsDocOf(undefined)).toBe(undefined);
    expect(jsDocOf('  ')).toBe(undefined);
  });
});

describe('firstParagraphOf', () => {
  it('should stop at the first blank line and at a tag', () => {
    expect(firstParagraphOf('One,\ntwo.\n\nThree.')).toEqual(['One,', 'two.']);
    expect(firstParagraphOf('One.\n@spec RFC 1')).toEqual(['One.']);
    expect(firstParagraphOf('@spec RFC 1')).toEqual([]);
    expect(firstParagraphOf(undefined)).toEqual([]);
  });
});

const SOURCE = `export function verifyClient(id: string): string {
  // [lookup] Look the client up — RFC 6749 §2.3
  // [^core.a.1]
  const client = find(id);
  if (client === undefined) {
    // [^core.a.lookup]
    throw new Error('unknown');
  }
  const pattern = /[^a-z]/; // not a marker: [^core.a.1]
  return client;
}
`;

describe('note markers', () => {
  it('should find the markers that are alone on their line', () => {
    expect(noteMarkersOf(SOURCE)).toEqual([
      { id: 'core.a.1', line: 3, indent: '  ' },
      { id: 'core.a.lookup', line: 6, indent: '    ' },
    ]);
  });

  it('should put the words of each note in place of its marker and keep every line at its number', () => {
    const noted = withNotes(SOURCE, new CommentIndex(parseComments(COMMENTS), 'en').notes);
    expect(noted.split('\n')).toHaveLength(SOURCE.split('\n').length);
    expect(noted.split('\n')[2]).toBe('  // The first note.');
    expect(noted.split('\n')[5]).toBe('    // 登録されたクライアントを探す。');
    expect(noted.split('\n')[1]).toBe('  // [lookup] Look the client up — RFC 6749 §2.3');
    expect(noted.split('\n')[8]).toBe('  const pattern = /[^a-z]/; // not a marker: [^core.a.1]');
  });

  it('should put the words of the language of the index', () => {
    expect(withNotes(SOURCE, new CommentIndex(parseComments(COMMENTS), 'ja').notes).split('\n')[2]).toBe('  // 最初のノート。');
  });

  it('should leave a marker whose note the comments file does not have', () => {
    expect(withNotes(SOURCE, new Map([['core.a.1', 'One.']])).split('\n')[5]).toBe('    // [^core.a.lookup]');
    expect(withNotes(SOURCE, new Map())).toBe(SOURCE);
  });

  it('should remove the lines of the markers for the generated code, and nothing else', () => {
    const without = withoutNoteMarkers(SOURCE);
    expect(without.split('\n')).toHaveLength(SOURCE.split('\n').length - 2);
    expect(without).not.toContain('// [^core.a.1]\n');
    expect(without).toContain('// [lookup] Look the client up');
    expect(without).toContain('/[^a-z]/; // not a marker: [^core.a.1]');
  });
});

describe('withoutComments', () => {
  it('should blank the comments and keep the code at its lines and columns', () => {
    const source = 'export function f(\n  /** The id. */\n  id: string, // of the client\n  kind: \'a // b\' | `c /* d */`,\n): void {}\n';
    const code = withoutComments(source);
    expect(code).toHaveLength(source.length);
    expect(code.split('\n').map((line) => line.trimEnd())).toEqual(['export function f(', '', '  id: string,', "  kind: 'a // b' | `c /* d */`,", '): void {}', '']);
  });

  it('should give a source without comments back as it is', () => {
    const source = 'export const a = 1;\n';
    expect(withoutComments(source)).toBe(source);
  });
});

describe('the function catalog', () => {
  const root = (comments?: CommentFile): FunctionRoot => ({
    name: 'core',
    directory: 'core',
    files: new Map([['a.ts', '/** In the code. */\nexport function verifyClient(): void {}\n\nexport function other(): void {}\n']]),
    ...(comments === undefined ? {} : { comments: new Map([['a.ts', comments]]) }),
  });

  it('should read the card of a function from its words in the comments file', () => {
    const card = analyzeFunctions([root(new CommentIndex(parseComments(COMMENTS), 'en').fileOf(['core:a.ts']))]).catalog.functions['core:a.ts#verifyClient'];
    expect(card?.summary).toBe('Verify the client.');
    expect(card?.description).toBe('The second paragraph, on two lines.');
    expect(card?.spec).toEqual(['RFC 6749 §2.3']);
    expect(card?.throws).toEqual(['{TokenError} invalid_client']);
  });

  it('should read the card in the language of the index', () => {
    const card = analyzeFunctions([root(new CommentIndex(parseComments(COMMENTS), 'ja').fileOf(['core:a.ts']))]).catalog.functions['core:a.ts#verifyClient'];
    expect(card?.summary).toBe('クライアントを検証する。');
    expect(card?.spec).toEqual(['RFC 6749 §2.3']);
  });

  it('should read the JSDoc in the code of a function without words in the comments file, and nothing for a function with neither', () => {
    const functions = analyzeFunctions([root(commentsOf({ other: 'The other one.' }))]).catalog.functions;
    expect(functions['core:a.ts#verifyClient']?.summary).toBe('In the code.');
    expect(functions['core:a.ts#other']?.summary).toBe('The other one.');
    expect(analyzeFunctions([root()]).catalog.functions['core:a.ts#other']?.summary).toBe('');
  });
});

describe('the endpoint meta', () => {
  const source = "export const endpoint = defineEndpoint({\n  id: 'token',\n  order: 1,\n  label: 'Token',\n  path: '/token',\n  methods: ['POST'],\n});\n";

  it('should read the summary of an endpoint from the words of its constant', () => {
    expect(readEndpointMeta(source, commentsOf({ endpoint: 'クライアントを認証し、\nトークンを返す。\n\nSecond paragraph.' }))?.summary).toBe('クライアントを認証し、トークンを返す。');
    expect(readEndpointMeta(source)?.summary).toBe(undefined);
    expect(readEndpointMeta(`/** In the code. */\n${source}`)?.summary).toBe('In the code.');
  });

  it('should give the catalog of a source the comments at the path of each endpoint.ts', () => {
    const catalog = buildSourceCatalog(new Map([['endpoints/token/endpoint.ts', source]]), new Map([['endpoints/token/endpoint.ts', commentsOf({ endpoint: 'Issue tokens.' })]]));
    expect(catalog.endpoints[0]?.summary).toBe('Issue tokens.');
  });
});

describe('the files the ids name', () => {
  const definition: ExtractionDefinition = {
    sources: {
      hono: { directory: '../../apps/hono/src', include: ['oidc-provider'], exclude: [] },
      nextjs: { directory: '../../apps/nextjs/src', include: ['app'], exclude: [], twins: { 'app/_oidc-provider': { source: 'hono', path: 'oidc-provider' } } },
    },
    libraries: { core: { directory: '../../apps/hono/src/oidc-provider/core', exclude: [] } },
    frameworks: {},
  };

  it('should name a file of a source by the source, and a file of a library inside it by the library', () => {
    expect(commentFileOf('hono', 'oidc-provider/client-auth.ts', definition)).toBe('hono:oidc-provider/client-auth.ts');
    expect(commentFileOf('hono', 'oidc-provider/core/pkce.ts', definition)).toBe('core:pkce.ts');
    expect(commentFileOf('nextjs', 'app/token/route.ts', definition)).toBe('nextjs:app/token/route.ts');
  });

  it('should name the twin of a file of a twin directory after its own file, by the root that holds it', () => {
    expect(twinOf('nextjs', 'app/_oidc-provider/client-auth.ts', definition)).toEqual({ source: 'hono', path: 'oidc-provider/client-auth.ts' });
    expect(twinOf('nextjs', 'app/token/route.ts', definition)).toBe(undefined);
    expect(commentFilesOf('nextjs', 'app/_oidc-provider/client-auth.ts', definition)).toEqual(['nextjs:app/_oidc-provider/client-auth.ts', 'hono:oidc-provider/client-auth.ts']);
    expect(commentFilesOf('nextjs', 'app/_oidc-provider/core/pkce.ts', definition)).toEqual(['nextjs:app/_oidc-provider/core/pkce.ts', 'core:pkce.ts']);
    expect(commentFilesOf('hono', 'oidc-provider/client-auth.ts', definition)).toEqual(['hono:oidc-provider/client-auth.ts']);
  });
});

describe('the comments file of the repository', () => {
  const definition = readExtractionDefinition();

  it('should give a file of a twin directory the words of its twin', () => {
    const hono = readSourceComments('hono', definition);
    const nextjs = readSourceComments('nextjs', definition);
    expect(hono.get('oidc-provider/client-auth.ts')?.docs.size).toBeGreaterThan(0);
    expect([...(nextjs.get('app/_oidc-provider/client-auth.ts')?.docs ?? [])]).toEqual([...(hono.get('oidc-provider/client-auth.ts')?.docs ?? [])]);
  });

  it('should have every note the code of the roots names', () => {
    const notes = readCommentIndex(definition)?.notes ?? new Map<string, string>();
    const missing: string[] = [];
    for (const root of readFunctionRoots(definition) ?? []) {
      for (const [path, source] of root.files) {
        for (const marker of noteMarkersOf(source)) if (!notes.has(marker.id)) missing.push(`${root.name}:${path}:${marker.line}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('should read every entry in English too, in the words it has', () => {
    const japanese = readCommentIndex(definition, undefined, 'ja');
    const english = readCommentIndex(definition, undefined, 'en');
    expect(english?.notes.size).toBe(japanese?.notes.size);
    expect(english?.files()).toEqual(japanese?.files());
  });

  it('should generate the code without its note markers', () => {
    const sources = readSourceFiles('hono', definition);
    expect([...sources.values()].some((source) => noteMarkersOf(source).length > 0)).toBe(true);
    for (const framework of ['hono', 'nextjs']) {
      const withMarkers = extractProvider({ framework, features: {} }).filter((file) => noteMarkersOf(file.content).length > 0);
      expect(withMarkers.map((file) => file.path)).toEqual([]);
    }
  });
});
