import { describe, it, expect } from 'vitest';
import { DEFAULT_FEATURES } from '../registry.js';
import { extractProvider } from '../generate.js';
import { readExtractionDefinition, readSourceLibraryFiles, sourceOfLibrary, type ExtractionDefinition } from '../extract/templates.js';

/**
 * A library of another source that a framework writes into its output
 * (extract.json `libraries` of a framework, as Next.js takes core from the
 * Hono source): a tiny Next.js app that re-exports it from a file of its own,
 * and the two files of the library.
 */
const DEFINITION: ExtractionDefinition = {
  sources: { app: { directory: 'unused', include: ['app'], exclude: [] } },
  libraries: { lib: { directory: 'unused', exclude: [] } },
  frameworks: { demo: { source: 'app', root: 'app', layout: 'nextjs', files: {}, libraries: { lib: '_oidc-provider/lib' } } },
};

const LIBRARY = new Map([
  ['index.ts', "export { answer } from './answer';\nexport type { Answer } from './answer';\n"],
  ['answer.ts', 'export type Answer = number;\nexport function answer(): Answer { return 42; }\n'],
]);

const REEXPORT = "export * from '../../../../other/src/lib';\n";
const USE = "import { answer } from './lib';\n\nexport const value = answer();\n";
const ROUTE = "import { answer } from '../_oidc-provider/lib';\n\nexport const value = answer();\n";

function generate(sourceFiles: Map<string, string>, library: Map<string, string> = LIBRARY) {
  const files = extractProvider({
    framework: 'demo',
    features: { ...DEFAULT_FEATURES },
    definition: DEFINITION,
    sourceFiles,
    libraryFiles: new Map([['lib', library]]),
  });
  return new Map(files.map((file) => [file.path, file.content]));
}

describe('extractProvider with a library a framework takes from another source', () => {
  it('should write the files of the library in place of the file that re-exports it', () => {
    const generated = generate(
      new Map([
        ['app/_oidc-provider/lib/index.ts', REEXPORT],
        ['app/_oidc-provider/use.ts', USE],
        ['app/token/route.ts', ROUTE],
      ]),
    );

    expect([...generated]).toEqual([
      ['_oidc-provider/lib/answer.ts', LIBRARY.get('answer.ts')],
      ['_oidc-provider/lib/index.ts', LIBRARY.get('index.ts')],
      ['_oidc-provider/use.ts', USE],
      ['token/route.ts', ROUTE],
    ]);
  });

  it('should leave out every file the source has in the directory of the library', () => {
    const generated = generate(
      new Map([
        ['app/_oidc-provider/lib/index.ts', REEXPORT],
        ['app/_oidc-provider/lib/extra.ts', 'export const extra = 1;\n'],
        ['app/_oidc-provider/use.ts', USE],
      ]),
    );

    expect([...generated.keys()]).toEqual(['_oidc-provider/lib/answer.ts', '_oidc-provider/lib/index.ts', '_oidc-provider/use.ts']);
  });

  it('should give the imports inside the library the style of the layout', () => {
    const library = new Map([
      ['index.ts', "export { answer } from './answer.js';\n"],
      ['answer.ts', 'export function answer(): number { return 42; }\n'],
    ]);

    const generated = generate(new Map([['app/_oidc-provider/lib/index.ts', REEXPORT], ['app/_oidc-provider/use.ts', USE]]), library);

    expect(generated.get('_oidc-provider/lib/index.ts')).toBe("export { answer } from './answer';\n");
  });
});

describe('the libraries of extract.json', () => {
  const definition = readExtractionDefinition();

  it('should find core in the Hono source, under oidc-provider/core', () => {
    expect(sourceOfLibrary('core', definition)).toEqual({ source: 'hono', path: 'oidc-provider/core' });
  });

  it('should read the files of core with the Hono source, without the tests', () => {
    const files = [...readSourceLibraryFiles('core', definition).keys()];

    expect([files.includes('index.ts'), files.includes('client-auth.ts'), files.some((path) => path.endsWith('.test.ts'))]).toEqual([true, true, false]);
  });

  it('should refuse a library that no source holds, which an output cannot take', () => {
    expect(() => sourceOfLibrary('experimental', definition)).toThrow(
      'The library "experimental" sits in no source of extract.json: an output holds only a library a source takes',
    );
  });
});
