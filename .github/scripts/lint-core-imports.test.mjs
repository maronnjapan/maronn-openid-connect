import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { lintSources } from './lint-core-imports.mjs';

/** The rules and lines a set of core files breaks. */
function findings(files) {
  return lintSources(Object.entries(files).map(([path, source]) => ({ path, source }))).map(({ path, line, rule }) => ({ path, line, rule }));
}

describe('the imports of core', () => {
  it('accepts relative imports of the copied files, type imports and re-exports included', () => {
    assert.deepEqual(findings({
      'packages/core/src/index.ts': "export * from './jwt.js';\nexport type { Jwk } from './jwks.js';\n",
      'packages/core/src/jwt.ts': "import { encode } from './util/encode.js';\nimport type { Jwk } from './jwks.js';\nexport function sign(jwk: Jwk): string { return encode(jwk); }\n",
      'packages/core/src/jwks.ts': 'export interface Jwk { kty: string }\n',
      'packages/core/src/util/encode.ts': "import type { Jwk } from '../jwks.js';\nexport function encode(jwk: Jwk): string { return jwk.kty; }\n",
    }), []);
  });

  it('rejects a package, a Node module and a file outside core, in every form of import', () => {
    const result = findings({
      'packages/core/src/a.ts': [
        "import type { webcrypto } from 'node:crypto';",
        "import { z } from 'zod';",
        "export { helper } from '../../experimental/src/helper.js';",
        "import fs = require('node:fs');",
        "const lazy = await import('node:path');",
        "type Key = import('node:crypto').webcrypto.CryptoKey;",
        "const name = 'x'; const computed = await import(name);",
        '',
      ].join('\n'),
    });
    assert.deepEqual(result.map(({ line, rule }) => ({ line, rule })), [
      { line: 1, rule: 'core-import-outside' },
      { line: 2, rule: 'core-import-outside' },
      { line: 3, rule: 'core-import-outside' },
      { line: 4, rule: 'core-import-outside' },
      { line: 5, rule: 'core-import-outside' },
      { line: 6, rule: 'core-import-outside' },
      { line: 7, rule: 'core-import-outside' },
    ]);
  });

  it('rejects an import of a test file or of a file that does not exist, which are not copied', () => {
    assert.deepEqual(findings({
      'packages/core/src/a.ts': "import { fixture } from './test-helpers.js';\nimport { run } from './a.test.js';\nimport { gone } from './gone.js';\n",
      'packages/core/src/test-helpers.ts': 'export const fixture = 1;\n',
      'packages/core/src/a.test.ts': 'export function run(): void {}\n',
    }), [
      { path: 'packages/core/src/a.ts', line: 1, rule: 'core-import-outside' },
      { path: 'packages/core/src/a.ts', line: 2, rule: 'core-import-outside' },
      { path: 'packages/core/src/a.ts', line: 3, rule: 'core-import-outside' },
    ]);
  });

  it('rejects a triple-slash reference directive', () => {
    assert.deepEqual(findings({
      'packages/core/src/a.ts': '/// <reference types="node" />\nexport const value = 1;\n',
    }), [{ path: 'packages/core/src/a.ts', line: 1, rule: 'core-reference' }]);
  });

  it('does not check the tests, which import vitest and are not copied', () => {
    assert.deepEqual(findings({
      'packages/core/src/a.test.ts': "import { describe } from 'vitest';\nimport { webcrypto } from 'node:crypto';\n",
      'packages/core/src/test-helpers.ts': "import { expect } from 'vitest';\n",
    }), []);
  });
});
