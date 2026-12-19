import { describe, it, expect } from 'vitest';
import { DEFAULT_FEATURES } from '../registry.js';
import { extractProvider } from '../generate.js';
import type { ExtractionDefinition } from '../extract/templates.js';

/**
 * A library the output holds (extract.json `libraries` with an `output`, as
 * core has): a tiny app of either layout that imports it by its package name,
 * and the two files of the library.
 */
function definitionOf(layout: 'hono' | 'nextjs'): ExtractionDefinition {
  return {
    sources: { app: { directory: 'unused', include: ['app'], exclude: [] } },
    libraries: { lib: { package: '@example/lib', directory: 'unused', exclude: [], output: 'lib' } },
    frameworks: { demo: { source: 'app', root: 'app', layout, files: {} } },
  };
}

const LIBRARY = new Map([
  ['index.ts', "export { answer } from './answer.js';\nexport type { Answer } from './answer.js';\n"],
  ['answer.ts', "export type Answer = number;\nexport function answer(): Answer { return 42; }\n"],
]);

const IMPORT = "import { answer } from '@example/lib';\n\nexport const value = answer();\n";

function generate(layout: 'hono' | 'nextjs', sourceFiles: Map<string, string>, library: Map<string, string> = LIBRARY) {
  const files = extractProvider({
    framework: 'demo',
    features: { ...DEFAULT_FEATURES },
    definition: definitionOf(layout),
    sourceFiles,
    libraryFiles: new Map([['lib', library]]),
  });
  return new Map(files.map((file) => [file.path, file.content]));
}

describe('extractProvider with a library the output holds', () => {
  it('should place the library in lib/ and point its package at lib/index.js in the hono layout', () => {
    const generated = generate('hono', new Map([['app/endpoints/token/steps/use.ts', IMPORT], ['app/app.ts', IMPORT]]));

    expect([...generated]).toEqual([
      ['app.ts', IMPORT.replace("'@example/lib'", "'./lib/index.js'")],
      ['endpoints/token/steps/use.ts', IMPORT.replace("'@example/lib'", "'../../../lib/index.js'")],
      ['lib/answer.ts', LIBRARY.get('answer.ts')],
      ['lib/index.ts', LIBRARY.get('index.ts')],
    ]);
  });

  it('should place the library in _oidc-provider/lib/ and import it and its files without extensions in the Next.js layout', () => {
    const generated = generate('nextjs', new Map([['app/token/route.ts', IMPORT], ['app/_oidc-provider/use.ts', IMPORT]]));

    expect([...generated]).toEqual([
      ['_oidc-provider/lib/answer.ts', LIBRARY.get('answer.ts')],
      ['_oidc-provider/lib/index.ts', "export { answer } from './answer';\nexport type { Answer } from './answer';\n"],
      ['_oidc-provider/use.ts', IMPORT.replace("'@example/lib'", "'./lib'")],
      ['token/route.ts', IMPORT.replace("'@example/lib'", "'../_oidc-provider/lib'")],
    ]);
  });

  it('should refuse a library without index.ts, which the imports of its package point at', () => {
    expect(() => generate('hono', new Map([['app/app.ts', IMPORT]]), new Map([['answer.ts', 'export const a = 1;\n']]))).toThrow(
      'The library "lib" has no index.ts: the output imports @example/lib through it',
    );
  });

  it('should refuse a file of the library that imports a relative path outside the library', () => {
    const library = new Map([...LIBRARY, ['outside.ts', "export { value } from '../app.js';\n"]]);

    expect(() => generate('hono', new Map([['app/app.ts', IMPORT]]), library)).toThrow(
      'lib/outside.ts imports ../app.js, which is not part of the library',
    );
  });

  it('should refuse a file of the app that the output would place in the directory of the library', () => {
    expect(() => generate('hono', new Map([['app/app.ts', IMPORT], ['app/lib/extra.ts', 'export const extra = 1;\n']]))).toThrow(
      'lib/extra.ts sits in lib/, where the output holds the library lib',
    );
  });
});
