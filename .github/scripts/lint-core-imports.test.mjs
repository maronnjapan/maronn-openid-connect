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

describe('the packages that do not use core', () => {
  it('accepts imports of their own files, of packages and of Node modules', () => {
    assert.deepEqual(findings({
      'packages/experimental/src/id-jag/issue-id-jag.ts': "import { validateIdTokenHint } from '../internal/index.js';\nimport type { Jwk } from '../internal/jwks.js';\n",
      'packages/experimental/src/internal/index.ts': "export * from './id-token.js';\n",
      'packages/experimental/src/internal/crypto-utils.test.ts': "import { describe } from 'vitest';\n",
      'packages/google-login/src/nonce.ts': "import { randomBytes } from 'node:crypto';\nimport { OAuth2Client } from 'google-auth-library';\n",
    }), []);
  });

  it('rejects the package of core, a subpath of it and a path into packages/core, in every form of import', () => {
    const result = findings({
      'packages/experimental/src/a.ts': [
        "import { generateRandomString } from '@maronn-openid-connect/core';",
        "import type { Jwk } from '@maronn-openid-connect/core';",
        "export { sign } from '@maronn-openid-connect/core/jwt';",
        "import { verify } from '../../core/src/crypto-utils.js';",
        "const lazy = await import('@maronn-openid-connect/core');",
        "type Key = import('../../core/src/jwks.js').Jwk;",
        "const core = require('@maronn-openid-connect/core');",
        '',
      ].join('\n'),
    });
    assert.deepEqual(result.map(({ path, line, rule }) => ({ path, line, rule })), [1, 2, 3, 4, 5, 6, 7].map((line) => ({
      path: 'packages/experimental/src/a.ts',
      line,
      rule: 'core-dependency',
    })));
  });

  it('checks the tests and the test fixtures as well, since they are not given core either', () => {
    assert.deepEqual(findings({
      'packages/experimental/src/id-jag/issue-id-jag.test.ts': "import { generateIdToken } from '@maronn-openid-connect/core';\n",
      'packages/google-login/src/test-helpers.ts': "import { generateRandomString } from '@maronn-openid-connect/core';\n",
    }), [
      { path: 'packages/experimental/src/id-jag/issue-id-jag.test.ts', line: 1, rule: 'core-dependency' },
      { path: 'packages/google-login/src/test-helpers.ts', line: 1, rule: 'core-dependency' },
    ]);
  });

  it('does not treat a package whose name only starts with the name of core as core', () => {
    assert.deepEqual(findings({
      'packages/experimental/src/a.ts': "import { x } from '@maronn-openid-connect/core-extra';\nimport { y } from '../../corelike/src/y.js';\n",
    }), []);
  });
});
