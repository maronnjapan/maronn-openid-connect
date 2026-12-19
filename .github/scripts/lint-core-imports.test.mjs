import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { lintNextjsCore, lintSources } from './lint-core-imports.mjs';

/** The rules and lines a set of core files breaks. */
function findings(files) {
  return lintSources(Object.entries(files).map(([path, source]) => ({ path, source }))).map(({ path, line, rule }) => ({ path, line, rule }));
}

describe('the imports of core', () => {
  it('accepts relative imports of the copied files without extensions, type imports and re-exports included', () => {
    assert.deepEqual(findings({
      'apps/hono/src/oidc-provider/core/index.ts': "export * from './jwt';\nexport type { Jwk } from './jwks';\n",
      'apps/hono/src/oidc-provider/core/jwt.ts': "import { encode } from './util/encode';\nimport type { Jwk } from './jwks';\nexport function sign(jwk: Jwk): string { return encode(jwk); }\n",
      'apps/hono/src/oidc-provider/core/jwks.ts': "export interface Jwk { kty: string; set?: import('./util/encode.js').Encoded }\n",
      'apps/hono/src/oidc-provider/core/util/encode.ts': "import type { Jwk } from '../jwks';\nexport type Encoded = string;\nexport function encode(jwk: Jwk): string { return jwk.kty; }\n",
    }), []);
  });

  it('rejects an import, a re-export or a dynamic import of core that names the extension, which Turbopack does not resolve', () => {
    const result = findings({
      'apps/hono/src/oidc-provider/core/a.ts': [
        "import { b } from './b.js';",
        "export { b as c } from './b.ts';",
        "import type { B } from './b.js';",
        "const lazy = await import('./b.js');",
        "export const value = b;",
        '',
      ].join('\n'),
      'apps/hono/src/oidc-provider/core/b.ts': 'export type B = number;\nexport const b: B = 1;\n',
    });
    assert.deepEqual(result.map(({ line, rule }) => ({ line, rule })), [1, 2, 3, 4].map((line) => ({ line, rule: 'core-import-extension' })));
  });

  it('rejects the import() of a type without .js, which the CLI leaves as it is for NodeNext', () => {
    assert.deepEqual(findings({
      'apps/hono/src/oidc-provider/core/a.ts': "export interface A { b?: import('./b').B }\n",
      'apps/hono/src/oidc-provider/core/b.ts': 'export type B = number;\n',
    }), [{ path: 'apps/hono/src/oidc-provider/core/a.ts', line: 1, rule: 'core-import-type-extension' }]);
  });

  it('rejects a package, a Node module and a file outside core, in every form of import', () => {
    const result = findings({
      'apps/hono/src/oidc-provider/core/a.ts': [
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
      'apps/hono/src/oidc-provider/core/a.ts': "import { fixture } from './test-helpers.js';\nimport { run } from './a.test.js';\nimport { gone } from './gone.js';\n",
      'apps/hono/src/oidc-provider/core/test-helpers.ts': 'export const fixture = 1;\n',
      'apps/hono/src/oidc-provider/core/a.test.ts': 'export function run(): void {}\n',
    }), [
      { path: 'apps/hono/src/oidc-provider/core/a.ts', line: 1, rule: 'core-import-outside' },
      { path: 'apps/hono/src/oidc-provider/core/a.ts', line: 2, rule: 'core-import-outside' },
      { path: 'apps/hono/src/oidc-provider/core/a.ts', line: 3, rule: 'core-import-outside' },
    ]);
  });

  it('rejects a triple-slash reference directive', () => {
    assert.deepEqual(findings({
      'apps/hono/src/oidc-provider/core/a.ts': '/// <reference types="node" />\nexport const value = 1;\n',
    }), [{ path: 'apps/hono/src/oidc-provider/core/a.ts', line: 1, rule: 'core-reference' }]);
  });

  it('does not check the tests, which import vitest and are not copied', () => {
    assert.deepEqual(findings({
      'apps/hono/src/oidc-provider/core/a.test.ts': "import { describe } from 'vitest';\nimport { webcrypto } from 'node:crypto';\n",
      'apps/hono/src/oidc-provider/core/test-helpers.ts': "import { expect } from 'vitest';\n",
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

  it('rejects the package of core, a subpath of it and a path into core or its re-export, in every form of import', () => {
    const result = findings({
      'packages/experimental/src/a.ts': [
        "import { generateRandomString } from '@maronn-openid-connect/core';",
        "import type { Jwk } from '@maronn-openid-connect/core';",
        "export { sign } from '@maronn-openid-connect/core/jwt';",
        "import { verify } from '../../../apps/hono/src/oidc-provider/core/crypto-utils';",
        "const lazy = await import('@maronn-openid-connect/core');",
        "type Key = import('../../../apps/nextjs/src/app/_oidc-provider/core/index.js').Jwk;",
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

describe('the directory of the Next.js app that re-exports core', () => {
  const NEXTJS_CORE = 'apps/nextjs/src/app/_oidc-provider/core';
  const REEXPORT = "/**\n * core sits in the Hono app.\n */\nexport * from '../../../../../hono/src/oidc-provider/core';\n";

  it('accepts an index.ts that only re-exports the core of the Hono app', () => {
    assert.deepEqual(lintNextjsCore([`${NEXTJS_CORE}/index.ts`], REEXPORT), []);
  });

  it('rejects a file beside index.ts, which the CLI would drop', () => {
    assert.deepEqual(
      lintNextjsCore([`${NEXTJS_CORE}/extra.ts`, `${NEXTJS_CORE}/index.ts`], REEXPORT).map(({ path, rule }) => ({ path, rule })),
      [{ path: `${NEXTJS_CORE}/extra.ts`, rule: 'core-reexport' }],
    );
  });

  it('rejects an index.ts that holds more than the re-export, re-exports another directory or is missing', () => {
    assert.deepEqual(
      [
        `${REEXPORT}export const extra = 1;\n`,
        "export * from '../../../../../hono/src/oidc-provider';\n",
        "export { verifyClientSecret } from '../../../../../hono/src/oidc-provider/core';\n",
        undefined,
      ].map((index) => lintNextjsCore(index === undefined ? [] : [`${NEXTJS_CORE}/index.ts`], index).map(({ rule }) => rule)),
      [['core-reexport'], ['core-reexport'], ['core-reexport'], ['core-reexport']],
    );
  });
});
