import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyAllowlist,
  honoLayerOf,
  isFrameworkModule,
  lintSources,
  lintTrees,
  markerIdsOf,
  nextjsLayerOf,
  normalizeImportExtensions,
} from './lint-provider-layers.mjs';

const HONO = 'apps/hono/src/oidc-provider';
const NEXTJS = 'apps/nextjs/src/app';

/** The rules and lines the lint reports for one file. */
function findings(path, source) {
  return lintSources([{ path, source }]).map(({ line, rule }) => ({ line, rule }));
}

describe('the layer of a file', () => {
  it('puts the handlers, the screens, the assembly and the db connection of Hono at the edge', () => {
    const layers = [
      'app.ts',
      'apply.ts',
      'cors.ts',
      'edge.ts',
      'views.tsx',
      'pages/errors.tsx',
      'pages/respond.ts',
      'endpoints/handler.ts',
      'endpoints/token/pipeline.ts',
      'endpoints/token/endpoint.ts',
      'endpoints/authorize/page.ts',
      'endpoints/login/page.tsx',
      'features/ciba/views.tsx',
      'features/feature.ts',
      'features/enabled.ts',
      'features/par/feature.ts',
      'db/index.ts',
      'db/sql/index.ts',
      'db/sql/instance.ts',
    ].map(honoLayerOf);
    assert.deepEqual([...new Set(layers)], ['edge']);
  });

  it('takes a request.ts as a mapper and the rest of Hono as shared', () => {
    assert.deepEqual(
      [
        'endpoints/token/request.ts',
        'features/dpop/request.ts',
        'endpoints/token/steps/parse-request.ts',
        'features/dpop/steps/verify-dpop-proof.ts',
        'client-auth.ts',
        'dependencies.ts',
        'session.ts',
        'db/sql/stores.ts',
        'endpoints/response.ts',
      ].map(honoLayerOf),
      ['mapper', 'mapper', 'shared', 'shared', 'shared', 'shared', 'shared', 'shared', 'shared'],
    );
  });

  it('puts everything outside _oidc-provider, provider.ts, http.ts and the page mappers of Next.js at the edge', () => {
    assert.deepEqual(
      [
        'token/route.ts',
        'login/page.tsx',
        'login/session.ts',
        '_oidc-provider/provider.ts',
        '_oidc-provider/http.ts',
        '_oidc-provider/endpoints/login/page-request.ts',
        '_oidc-provider/error-view.tsx',
      ].map(nextjsLayerOf),
      ['edge', 'edge', 'edge', 'edge', 'edge', 'edge', 'edge'],
    );
  });

  it('gives a file under _oidc-provider the layer it has in the Hono tree', () => {
    assert.deepEqual(
      ['_oidc-provider/endpoints/token/request.ts', '_oidc-provider/endpoints/token/steps/parse-request.ts', '_oidc-provider/client-auth.ts'].map(nextjsLayerOf),
      ['mapper', 'shared', 'shared'],
    );
  });

  it('puts core in a layer of its own in both trees, which no rule pairs', () => {
    assert.deepEqual(
      [honoLayerOf('core/client-auth.ts'), honoLayerOf('core/index.ts'), nextjsLayerOf('_oidc-provider/core/index.ts'), honoLayerOf('core-request.ts')],
      ['core', 'core', 'core', 'shared'],
    );
  });
});

describe('the framework modules', () => {
  it('recognizes hono, its subpaths and scoped packages, and next with its subpaths', () => {
    assert.deepEqual(
      ['hono', 'hono/cookie', '@hono/node-server', 'next', 'next/server', 'next/headers'].map(isFrameworkModule),
      [true, true, true, true, true, true],
    );
  });

  it('does not take other modules for a framework', () => {
    assert.deepEqual(
      ['@maronn-openid-connect/core', './hono.js', 'honolulu', 'nextafter', 'jose'].map(isFrameworkModule),
      [false, false, false, false, false],
    );
  });
});

describe('a shared file', () => {
  const path = `${HONO}/endpoints/token/steps/fixture.ts`;

  it('accepts typed dependencies, values and the description of a response', () => {
    const source = `
import type { ProviderDependencies } from '../../../dependencies.js';
import type { EndpointResponse } from '../../response.js';
export interface Input { contentType: string | null; body: string | null }
export async function run(deps: Pick<ProviderDependencies, 'config'>, input: Input): Promise<EndpointResponse | undefined> {
  const names = ['a'].map((c) => c.toUpperCase());
  const response = await deps.outboundFetch('https://example.com');
  return { status: response.status, body: { names, input } };
}
`;
    assert.deepEqual(findings(path, source), []);
  });

  it('rejects an import of the framework, also as a type, a re-export or a dynamic import', () => {
    const source = `import { Hono } from 'hono';
import type { Context } from 'hono';
export { getCookie } from 'hono/cookie';
import { cookies } from 'next/headers';
export async function load() { return import('next/navigation'); }
export type C = import('hono').Env;
`;
    assert.deepEqual(findings(path, source), [
      { line: 1, rule: 'framework-import' },
      { line: 2, rule: 'framework-import' },
      { line: 3, rule: 'framework-import' },
      { line: 4, rule: 'framework-import' },
      { line: 5, rule: 'framework-import' },
      { line: 6, rule: 'framework-import' },
    ]);
  });

  it('rejects a function that takes the request context as any', () => {
    const source = `export function a(c: any): string { return c.get('x'); }
export function b(_c: any, context: any, value: any): void {}
`;
    assert.deepEqual(findings(path, source), [
      { line: 1, rule: 'context-parameter' },
      { line: 2, rule: 'context-parameter' },
      { line: 2, rule: 'context-parameter' },
    ]);
  });

  it('rejects the request and response types of a framework and of the Fetch API in parameters and return types', () => {
    const source = `export function a(request: Request): void {}
export async function b(): Promise<Response | undefined> { return undefined; }
export function c(input: { headers: Headers; form: FormData[] }): void {}
export function d(c: Context<Env>, w: WebContext, n: NextRequest): void {}
export function e(x: import('next/server').NextRequest): void {}
`;
    assert.deepEqual(findings(path, source), [
      { line: 1, rule: 'framework-type' },
      { line: 2, rule: 'framework-type' },
      { line: 3, rule: 'framework-type' },
      { line: 3, rule: 'framework-type' },
      { line: 4, rule: 'framework-type' },
      { line: 4, rule: 'framework-type' },
      { line: 4, rule: 'framework-type' },
      { line: 5, rule: 'framework-type' },
      { line: 5, rule: 'framework-import' },
    ]);
  });

  it('checks the methods, the arrow functions and the signatures of types too', () => {
    const source = `export interface Resolver { resolve(request: Request): string }
export type Handler = (request: Request) => void;
export const handlers = { run(request: Request) { return [1].map((value: number, index: number) => (r: Response) => r); } };
`;
    assert.deepEqual(findings(path, source), [
      { line: 1, rule: 'framework-type' },
      { line: 2, rule: 'framework-type' },
      { line: 3, rule: 'framework-type' },
      { line: 3, rule: 'framework-type' },
    ]);
  });

  it('leaves the edge, the test files and the files outside both trees alone', () => {
    const source = `import { Hono } from 'hono';
export function handle(c: any, request: Request): Response { throw new Error('x'); }
`;
    assert.deepEqual(
      [
        `${HONO}/endpoints/token/pipeline.ts`,
        `${HONO}/app.ts`,
        `${HONO}/endpoints/token/steps/fixture.test.ts`,
        `${NEXTJS}/token/route.ts`,
        `${NEXTJS}/_oidc-provider/provider.ts`,
        'packages/experimental/src/fixture.ts',
      ].map((edge) => findings(edge, source)),
      [[], [], [], [], [], []],
    );
  });

  it('applies the same rules under _oidc-provider of the Next.js tree', () => {
    const source = `import { cookies } from 'next/headers';
export function read(request: NextRequest): Response { return new Response(null); }
`;
    assert.deepEqual(findings(`${NEXTJS}/_oidc-provider/transaction.ts`, source), [
      { line: 1, rule: 'framework-import' },
      { line: 2, rule: 'framework-type' },
      { line: 2, rule: 'framework-type' },
    ]);
  });
});

describe('a mapper', () => {
  const path = `${HONO}/endpoints/token/request.ts`;

  it('accepts a function that takes values out of a Request with imports of types only', () => {
    const source = `
import type { TokenRequestInput } from './steps/parse-request.js';
import { type Other } from './other.js';
export type { TokenRequestInput } from './steps/parse-request.js';
export async function tokenRequestOf(request: Request): Promise<TokenRequestInput> {
  return { contentType: request.headers.get('Content-Type'), body: await request.text().catch(() => null) };
}
`;
    assert.deepEqual(findings(path, source), []);
  });

  it('rejects a throw', () => {
    const source = `export function of(request: Request): string {
  const value = request.headers.get('X');
  if (value === null) throw new Error('missing');
  return value;
}
`;
    assert.deepEqual(findings(path, source), [{ line: 3, rule: 'mapper-throw' }]);
  });

  it('rejects an import of a value, a side-effect import, a value re-export and a dynamic import', () => {
    const source = `import { parse } from './parse.js';
import './side.js';
import defaults, { type T } from './defaults.js';
import * as all from './all.js';
export { parse as reparse } from './parse.js';
export async function of(request: Request) { return (await import('./late.js')).of(request); }
`;
    assert.deepEqual(findings(path, source), [
      { line: 1, rule: 'mapper-import' },
      { line: 2, rule: 'mapper-import' },
      { line: 3, rule: 'mapper-import' },
      { line: 4, rule: 'mapper-import' },
      { line: 5, rule: 'mapper-import' },
      { line: 6, rule: 'mapper-import' },
    ]);
  });

  it('rejects an import of the framework even as a type', () => {
    const source = `import type { Context } from 'hono';
export function of(request: Request): string | null { return request.headers.get('X'); }
`;
    assert.deepEqual(findings(path, source), [{ line: 1, rule: 'framework-import' }]);
  });
});

describe('the two trees', () => {
  const step = `import { parse } from './parse.js';\nexport function run(): string { return parse(); }\n`;
  const pipeline = (ids) => ids.map((id) => `  // [${id}] label`).join('\n');
  const endpoint = (path) => `export const endpoint = defineEndpoint({\n  id: 'x',\n  path: '${path}',\n  steps: [],\n});\n`;

  it('accepts shared files that differ only in the extension of their relative imports', () => {
    const hono = new Map([['endpoints/token/steps/run.ts', step], ['endpoints/token/request.ts', step]]);
    const nextjs = new Map([
      ['_oidc-provider/endpoints/token/steps/run.ts', step.replace("'./parse.js'", "'./parse'")],
      ['_oidc-provider/endpoints/token/request.ts', step.replace("'./parse.js'", "'./parse'")],
    ]);
    assert.deepEqual(lintTrees(hono, nextjs), []);
  });

  it('reports a shared file the Next.js tree lacks or holds with another content', () => {
    const hono = new Map([['client-auth.ts', step], ['session.ts', step], ['app.ts', 'edge']]);
    const nextjs = new Map([['_oidc-provider/session.ts', step.replace('parse()', 'parse(1)')]]);
    assert.deepEqual(
      lintTrees(hono, nextjs).map(({ path, rule }) => ({ path, rule })),
      [
        { path: `${NEXTJS}/_oidc-provider/client-auth.ts`, rule: 'shared-file-missing' },
        { path: `${NEXTJS}/_oidc-provider/session.ts`, rule: 'shared-file-differs' },
      ],
    );
  });

  it('reports a shared file only the Next.js tree holds, but not its edge', () => {
    const hono = new Map([['app.ts', 'edge']]);
    const nextjs = new Map([
      ['_oidc-provider/transaction.ts', step],
      ['_oidc-provider/provider.ts', step],
      ['_oidc-provider/http.ts', step],
      ['_oidc-provider/app.ts', step],
      ['token/route.ts', step],
    ]);
    assert.deepEqual(
      lintTrees(hono, nextjs).map(({ path, rule }) => ({ path, rule })),
      [{ path: `${NEXTJS}/_oidc-provider/transaction.ts`, rule: 'shared-file-unpaired' }],
    );
  });

  it('accepts an endpoint whose steps come in the same order in the pipeline and in the Route Handler', () => {
    const hono = new Map([
      ['endpoints/token/endpoint.ts', endpoint('/token')],
      ['endpoints/token/pipeline.ts', pipeline(['parse-request', 'authenticate-client', 'respond'])],
    ]);
    const nextjs = new Map([
      ['token/endpoint.ts', endpoint('/token')],
      ['token/route.ts', pipeline(['parse-request', 'authenticate-client', 'respond'])],
    ]);
    assert.deepEqual(lintTrees(hono, nextjs), []);
  });

  it('reads the steps of a screen from the pipeline.ts beside its endpoint.ts, not from a Route Handler', () => {
    const hono = new Map([
      ['endpoints/login/endpoint.ts', endpoint('/login')],
      ['endpoints/login/pipeline.ts', pipeline(['load-transaction', 'authenticate-user'])],
    ]);
    const nextjs = new Map([
      ['login/endpoint.ts', endpoint('/login')],
      ['login/pipeline.ts', pipeline(['load-transaction', 'authenticate-user'])],
      ['login/route.ts', pipeline(['something-else'])],
    ]);
    assert.deepEqual(lintTrees(hono, nextjs), []);
  });

  it('accepts an endpoint.ts that differs only in the line that imports defineEndpoint', () => {
    const hono = new Map([['features/ciba/endpoints/ciba/endpoint.ts', `import { defineEndpoint } from '../../../../endpoints/step.js';\n${endpoint('/ciba')}`]]);
    const nextjs = new Map([
      ['(ciba)/ciba/endpoint.ts', `import { defineEndpoint } from '../../_oidc-provider/endpoints/step';\n${endpoint('/ciba')}`],
      ['(ciba)/ciba/route.ts', 'export function GET() {}\n'],
    ]);
    assert.deepEqual(lintTrees(hono, nextjs), []);
  });

  it('reports the first step that differs and a missing step', () => {
    const hono = new Map([
      ['endpoints/token/endpoint.ts', endpoint('/token')],
      ['endpoints/token/pipeline.ts', pipeline(['parse-request', 'authenticate-client'])],
      ['endpoints/userinfo/endpoint.ts', endpoint('/userinfo')],
      ['endpoints/userinfo/pipeline.ts', pipeline(['read-token', 'respond'])],
    ]);
    const nextjs = new Map([
      ['token/endpoint.ts', endpoint('/token')],
      ['token/route.ts', pipeline(['load-signing-keys', 'parse-request', 'authenticate-client'])],
      ['userinfo/endpoint.ts', endpoint('/userinfo')],
      ['userinfo/route.ts', pipeline(['read-token'])],
    ]);
    assert.deepEqual(
      lintTrees(hono, nextjs).map(({ path, rule, message }) => ({ path, rule, step: /step \d+ is \[[^\]]*\] in Hono and \[[^\]]*\] in Next\.js/.exec(message)?.[0] })),
      [
        { path: `${HONO}/endpoints/token/pipeline.ts`, rule: 'step-order', step: 'step 1 is [parse-request] in Hono and [load-signing-keys] in Next.js' },
        { path: `${HONO}/endpoints/userinfo/pipeline.ts`, rule: 'step-order', step: 'step 2 is [respond] in Hono and [(none)] in Next.js' },
      ],
    );
  });

  it('reports an endpoint the Next.js tree does not serve, and an endpoint.ts with another content', () => {
    const hono = new Map([
      ['endpoints/jwks/endpoint.ts', endpoint('/jwks')],
      ['endpoints/jwks/pipeline.ts', pipeline(['respond'])],
      ['features/ciba/endpoints/ciba/endpoint.ts', endpoint('/ciba')],
      ['endpoints/token/endpoint.ts', endpoint('/token')],
    ]);
    const nextjs = new Map([
      // An endpoint.ts without a route.ts or a pipeline.ts beside it serves nothing.
      ['jwks/endpoint.ts', endpoint('/jwks')],
      ['token/endpoint.ts', endpoint('/token').replace("id: 'x'", "id: 'y'")],
      ['token/route.ts', ''],
    ]);
    assert.deepEqual(
      lintTrees(hono, nextjs).map(({ path, rule }) => ({ path, rule })),
      [
        { path: `${HONO}/endpoints/jwks/endpoint.ts`, rule: 'endpoint-missing' },
        { path: `${HONO}/features/ciba/endpoints/ciba/endpoint.ts`, rule: 'endpoint-missing' },
        { path: `${NEXTJS}/token/endpoint.ts`, rule: 'endpoint-differs' },
      ],
    );
  });

  it('reads the step ids of the marker lines and drops the .js of relative specifiers only', () => {
    assert.deepEqual(
      [
        markerIdsOf("    // [parse-request] label\n  const a = 1; // [not-a-marker]\n    // [verify] (feature: dpop) label\n"),
        normalizeImportExtensions("import a from './a.js';\nimport b from \"../b.js\";\nimport c from 'pkg/c.js';\nconst d = 'e.js';\n"),
      ],
      [
        ['parse-request', 'verify'],
        "import a from './a';\nimport b from \"../b\";\nimport c from 'pkg/c.js';\nconst d = 'e.js';\n",
      ],
    );
  });

  it('reads the index of a directory the Hono tree imports as the directory the Next.js tree imports', () => {
    assert.deepEqual(
      [
        normalizeImportExtensions("import { a } from '../../core/index.js';\nimport { b } from './features/indexes.js';\n"),
        normalizeImportExtensions("import { a } from '../../core';\nimport { b } from './features/indexes';\n"),
      ],
      [
        "import { a } from '../../core';\nimport { b } from './features/indexes';\n",
        "import { a } from '../../core';\nimport { b } from './features/indexes';\n",
      ],
    );
  });
});

describe('the allowlist', () => {
  const violation = (rule, path) => ({ path, line: 1, rule, message: 'm' });

  it('hides the violations it lists and reports the others', () => {
    const violations = [violation('framework-type', 'a.ts'), violation('framework-type', 'a.ts'), violation('framework-import', 'a.ts'), violation('framework-type', 'b.ts')];
    assert.deepEqual(
      applyAllowlist(violations, { 'framework-type': ['a.ts'] }).map(({ path, rule }) => ({ path, rule })),
      [
        { path: 'a.ts', rule: 'framework-import' },
        { path: 'b.ts', rule: 'framework-type' },
      ],
    );
  });

  it('reports an entry whose file keeps the rule now', () => {
    const reported = applyAllowlist([violation('framework-type', 'a.ts')], { 'framework-type': ['a.ts', 'gone.ts'], 'mapper-throw': ['a.ts'] });
    assert.deepEqual(
      reported.map(({ rule, message }) => ({ rule, entry: /lists (\S+) under (\S+),/.exec(message)?.slice(1) })),
      [
        { rule: 'allowlist-stale', entry: ['gone.ts', 'framework-type'] },
        { rule: 'allowlist-stale', entry: ['a.ts', 'mapper-throw'] },
      ],
    );
  });
});
