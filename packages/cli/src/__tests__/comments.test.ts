import { describe, expect, it } from 'vitest';
import { commentsPathOf, firstParagraphOf, jsDocOf, noteMarkersOf, parseComments, withNotes, withoutComments, withoutNoteMarkers } from '../extract/comments.js';
import { analyzeFunctions, type FunctionRoot } from '../extract/functions.js';
import { buildSourceCatalog, readEndpointMeta } from '../extract/meta.js';
import { extractProvider } from '../generate.js';
import { readExtractionDefinition, readFunctionRoots, readSourceComments, readSourceFiles, twinOf } from '../extract/templates.js';

const COMMENTS = `## verifyClient

Verify the client.

The second paragraph,
on two lines.

@spec RFC 6749 §2.3
@throws {TokenError} invalid_client

[^1]: The first note.
[^lookup]: 登録されたクライアントを探す。

## ClientResolver.findClient

Find the client by its id.
`;

describe('parseComments', () => {
  it('should read the text of each section, tags included, without the blank lines around it', () => {
    const file = parseComments(COMMENTS);
    expect(file.docs.get('verifyClient')).toBe('Verify the client.\n\nThe second paragraph,\non two lines.\n\n@spec RFC 6749 §2.3\n@throws {TokenError} invalid_client');
    expect(file.docs.get('ClientResolver.findClient')).toBe('Find the client by its id.');
  });

  it('should read the notes by id and keep them under the section that defines them', () => {
    const file = parseComments(COMMENTS);
    expect([...file.notes]).toEqual([
      ['1', 'The first note.'],
      ['lookup', '登録されたクライアントを探す。'],
    ]);
    expect(file.sections).toEqual([
      { name: '', notes: [] },
      { name: 'verifyClient', notes: ['1', 'lookup'] },
      { name: 'ClientResolver.findClient', notes: [] },
    ]);
  });

  it('should keep the notes above the first section, and take a heading of another level for text', () => {
    const file = parseComments('[^1]: Above.\n\n## f\n\n### Not a section\n# Neither\n');
    expect(file.sections[0]).toEqual({ name: '', notes: ['1'] });
    expect(file.docs.get('f')).toBe('### Not a section\n# Neither');
  });

  it('should read an empty file as no section and no note', () => {
    const file = parseComments('');
    expect(file.docs.size).toBe(0);
    expect(file.notes.size).toBe(0);
  });
});

describe('jsDocOf', () => {
  it('should write one line as a one-line block and several as a block of lines', () => {
    expect(jsDocOf('Verify the client.')).toBe('/** Verify the client. */');
    expect(jsDocOf('Verify.\n\n@spec RFC 6749 §2.3')).toBe('/**\n * Verify.\n *\n * @spec RFC 6749 §2.3\n */');
  });

  it('should give nothing for a section without a text', () => {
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
  // [^1]
  const client = find(id);
  if (client === undefined) {
    // [^lookup]
    throw new Error('unknown');
  }
  const pattern = /[^a-z]/; // not a marker: [^1]
  return client;
}
`;

describe('note markers', () => {
  it('should find the markers that are alone on their line', () => {
    expect(noteMarkersOf(SOURCE)).toEqual([
      { id: '1', line: 3, indent: '  ' },
      { id: 'lookup', line: 6, indent: '    ' },
    ]);
  });

  it('should put the words of each note in place of its marker and keep every line at its number', () => {
    const noted = withNotes(SOURCE, parseComments(COMMENTS).notes);
    expect(noted.split('\n')).toHaveLength(SOURCE.split('\n').length);
    expect(noted.split('\n')[2]).toBe('  // The first note.');
    expect(noted.split('\n')[5]).toBe('    // 登録されたクライアントを探す。');
    expect(noted.split('\n')[1]).toBe('  // [lookup] Look the client up — RFC 6749 §2.3');
    expect(noted.split('\n')[8]).toBe('  const pattern = /[^a-z]/; // not a marker: [^1]');
  });

  it('should leave a marker whose note is not defined', () => {
    expect(withNotes(SOURCE, new Map([['1', 'One.']])).split('\n')[5]).toBe('    // [^lookup]');
    expect(withNotes(SOURCE, new Map())).toBe(SOURCE);
  });

  it('should remove the lines of the markers for the generated code, and nothing else', () => {
    const without = withoutNoteMarkers(SOURCE);
    expect(without.split('\n')).toHaveLength(SOURCE.split('\n').length - 2);
    expect(without).not.toContain('// [^1]\n');
    expect(without).toContain('// [lookup] Look the client up');
    expect(without).toContain('/[^a-z]/; // not a marker: [^1]');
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

describe('commentsPathOf', () => {
  it('should name the comments file after its source file', () => {
    expect(commentsPathOf('oidc-provider/core/client-auth.ts')).toBe('oidc-provider/core/client-auth.ts.md');
  });
});

describe('the function catalog', () => {
  const root = (comments?: string): FunctionRoot => ({
    name: 'core',
    directory: 'core',
    files: new Map([['a.ts', '/** In the code. */\nexport function verifyClient(): void {}\n\nexport function other(): void {}\n']]),
    ...(comments === undefined ? {} : { comments: new Map([['a.ts', comments]]) }),
  });

  it('should read the card of a function from its section of the comments file', () => {
    const card = analyzeFunctions([root(COMMENTS)]).catalog.functions['core:a.ts#verifyClient'];
    expect(card?.summary).toBe('Verify the client.');
    expect(card?.description).toBe('The second paragraph, on two lines.');
    expect(card?.spec).toEqual(['RFC 6749 §2.3']);
    expect(card?.throws).toEqual(['{TokenError} invalid_client']);
  });

  it('should read the JSDoc in the code of a function without a section, and nothing for a function with neither', () => {
    const functions = analyzeFunctions([root('## other\n\nThe other one.\n')]).catalog.functions;
    expect(functions['core:a.ts#verifyClient']?.summary).toBe('In the code.');
    expect(functions['core:a.ts#other']?.summary).toBe('The other one.');
    expect(analyzeFunctions([root()]).catalog.functions['core:a.ts#other']?.summary).toBe('');
  });
});

describe('the endpoint meta', () => {
  const source = "export const endpoint = defineEndpoint({\n  id: 'token',\n  order: 1,\n  label: 'Token',\n  path: '/token',\n  methods: ['POST'],\n});\n";

  it('should read the summary of an endpoint from the section named after its constant', () => {
    expect(readEndpointMeta(source, '## endpoint\n\nクライアントを認証し、\nトークンを返す。\n\nSecond paragraph.\n')?.summary).toBe('クライアントを認証し、トークンを返す。');
    expect(readEndpointMeta(source)?.summary).toBe(undefined);
    expect(readEndpointMeta(`/** In the code. */\n${source}`)?.summary).toBe('In the code.');
  });

  it('should give the catalog of a source the comments file at the path of each endpoint.ts', () => {
    const catalog = buildSourceCatalog(new Map([['endpoints/token/endpoint.ts', source]]), new Map([['endpoints/token/endpoint.ts', '## endpoint\n\nIssue tokens.\n']]));
    expect(catalog.endpoints[0]?.summary).toBe('Issue tokens.');
  });
});

describe('the comments files of the repository', () => {
  const definition = readExtractionDefinition();

  it('should give a file of a twin directory the comments file of its twin', () => {
    expect(twinOf('nextjs', 'app/_oidc-provider/client-auth.ts', definition)).toEqual({ source: 'hono', path: 'oidc-provider/client-auth.ts' });
    expect(twinOf('nextjs', 'app/token/route.ts', definition)).toBe(undefined);
    const hono = readSourceComments('hono', definition);
    const nextjs = readSourceComments('nextjs', definition);
    expect(hono.get('oidc-provider/client-auth.ts')).toBeDefined();
    expect(nextjs.get('app/_oidc-provider/client-auth.ts')).toBe(hono.get('oidc-provider/client-auth.ts'));
  });

  it('should define every note the code of the roots names', () => {
    const missing: string[] = [];
    for (const root of readFunctionRoots(definition) ?? []) {
      for (const [path, source] of root.files) {
        const notes = parseComments(root.comments?.get(path) ?? '').notes;
        for (const marker of noteMarkersOf(source)) if (!notes.has(marker.id)) missing.push(`${root.name}:${path}:${marker.line}`);
      }
    }
    expect(missing).toEqual([]);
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
