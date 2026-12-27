import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyAllowlist,
  honoLayerOf,
  isFrameworkModule,
  lintSources,
  lintTrees,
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
  it('takes hono.ts, nextjs.ts and everything outside _oidc-provider for the framework', () => {
    assert.deepEqual(
      [
        honoLayerOf('hono.ts'),
        nextjsLayerOf('_oidc-provider/nextjs.ts'),
        nextjsLayerOf('token/route.ts'),
        nextjsLayerOf('login/page.tsx'),
        nextjsLayerOf('(ciba)/ciba/route.ts'),
        nextjsLayerOf('layout.tsx'),
      ],
      ['framework', 'framework', 'framework', 'framework', 'framework', 'framework'],
    );
  });

  it('does not take the file of one framework for that of another tree', () => {
    assert.deepEqual([honoLayerOf('nextjs.ts'), nextjsLayerOf('_oidc-provider/hono.ts'), honoLayerOf('endpoints/hono.ts')], ['shared', 'shared', 'shared']);
  });

  it('puts the blocks of an endpoint, its meta and what every endpoint is answered through in the handlers of both trees', () => {
    const paths = ['endpoints/token/pipeline.ts', 'endpoints/token/endpoint.ts', 'features/par/endpoints/par/pipeline.ts', 'endpoints/handler.ts', 'endpoints/serve.ts', 'cors.ts'];
    assert.deepEqual(
      [...new Set([...paths.map(honoLayerOf), ...paths.map((path) => nextjsLayerOf(`_oidc-provider/${path}`))])],
      ['handler'],
    );
  });

  it('puts the screens, the assembly, the registration of the features and the db connection of both trees at the edge', () => {
    const paths = [
      'app.ts',
      'provider.ts',
      'edge.ts',
      'views.tsx',
      'error-view.tsx',
      'pages/errors.tsx',
      'pages/error-redirect.ts',
      'endpoints/authorize/page.ts',
      'endpoints/login/page.tsx',
      'endpoints/authorize/pages.ts',
      'endpoints/login/login-method-view.ts',
      'features/ciba/views.tsx',
      'features/ciba/endpoints/ciba/screens.ts',
      'features/feature.ts',
      'features/enabled.ts',
      'features/par/feature.ts',
      'db/index.ts',
      'db/sql/index.ts',
      'db/sql/instance.ts',
    ];
    assert.deepEqual(
      [...new Set([...paths.map(honoLayerOf), ...paths.map((path) => nextjsLayerOf(`_oidc-provider/${path}`))])],
      ['edge'],
    );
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
  it('recognizes hono, next, express and fastify with their subpaths and scoped packages', () => {
    assert.deepEqual(
      ['hono', 'hono/cookie', '@hono/node-server', 'next', 'next/server', 'next/headers', 'express', 'express-session', 'fastify', '@fastify/cookie'].map(isFrameworkModule),
      [true, true, true, true, true, true, true, true, true, true],
    );
  });

  it('does not take other modules for a framework', () => {
    assert.deepEqual(
      ['@maronn-openid-connect/core', './hono.js', 'honolulu', 'nextafter', 'expressive', 'jose', 'react'].map(isFrameworkModule),
      [false, false, false, false, false, false, false],
    );
  });
});

describe('an import of the framework', () => {
  const source = `import type { Context } from 'hono';
import { headers } from 'next/headers';
import express from 'express';
`;
  const lines = [
    { line: 1, rule: 'framework-import' },
    { line: 2, rule: 'framework-import' },
    { line: 3, rule: 'framework-import' },
  ];

  it('is reported in a handler, a screen, the assembly and the registration of a feature', () => {
    const paths = ['endpoints/token/pipeline.ts', 'endpoints/serve.ts', 'cors.ts', 'endpoints/login/page.tsx', 'app.ts', 'features/par/feature.ts', 'db/kv/instance.ts'];
    assert.deepEqual(
      [...paths.map((path) => findings(`${HONO}/${path}`, source)), ...[...paths, 'provider.ts'].map((path) => findings(`${NEXTJS}/_oidc-provider/${path}`, source))],
      [...paths, ...paths, 'provider.ts'].map(() => lines),
    );
  });

  it('is accepted in the file of the framework and in the files of the router of Next.js', () => {
    assert.deepEqual(
      [`${HONO}/hono.ts`, `${NEXTJS}/_oidc-provider/nextjs.ts`, `${NEXTJS}/token/route.ts`, `${NEXTJS}/login/page.tsx`].map((path) => findings(path, source)),
      [[], [], [], []],
    );
  });

  it('is accepted for the JSX runtime of Hono in a .tsx file only', () => {
    const jsx = `import type { Child } from 'hono/jsx';
import type { JSX } from 'hono/jsx/jsx-runtime';
import { html } from 'hono/html';
import { getCookie } from 'hono/cookie';
`;
    assert.deepEqual(
      [findings(`${HONO}/views.tsx`, jsx), findings(`${HONO}/pages/screen.ts`, jsx).map(({ line }) => line)],
      [[{ line: 4, rule: 'framework-import' }], [1, 2, 3, 4]],
    );
  });
});

describe('a handler and the edge', () => {
  const paths = [`${HONO}/endpoints/token/pipeline.ts`, `${HONO}/endpoints/login/page.tsx`, `${NEXTJS}/_oidc-provider/pages/error-redirect.ts`];

  it('may take the ProviderRequest and return the ProviderResponse', () => {
    const source = `import type { EndpointInput, ProviderRequest, ProviderResponse } from '../handler.js';
export async function answer({ request, deps }: EndpointInput): Promise<ProviderResponse> { return { status: 200, headers: {}, cookies: [], body: request.query }; }
export function read(request: ProviderRequest): void {}
`;
    assert.deepEqual(paths.map((path) => findings(path, source)), [[], [], []]);
  });

  it('takes and returns no request and response of the Fetch API', () => {
    const source = `export async function answer(request: Request): Promise<Response> { return send(request); }
`;
    const violations = [{ line: 1, rule: 'framework-type' }, { line: 1, rule: 'framework-type' }];
    assert.deepEqual(paths.map((path) => findings(path, source)), [violations, violations, violations]);
  });

  it('names the request and response of the Fetch API in no type, but for a variable that holds what fetch() answered with', () => {
    const source = `export interface Input { request: Request; read: () => string }
export type Answer = Response | undefined;
export interface Mine extends Response { extra: string }
export class Kept { headers?: Headers; }
export interface ByName { [name: string]: Response }
export const keep = <R extends Request>(value: R): R => value;
export const kept: { request?: Request } = {};
export const read = async (send: typeof fetch): Promise<number> => { let response: Response | undefined; response = await send('https://rp.example.com'); return response.status; };
`;
    const violations = [1, 2, 3, 4, 5, 6, 7].map((line) => ({ line, rule: 'framework-type' }));
    assert.deepEqual(paths.map((path) => findings(path, source)), [violations, violations, violations]);
  });

  it('builds no request and response of the Fetch API', () => {
    const source = `export const a = () => new Response('a');
export const b = () => Response.json({});
export const c = () => new Request('https://op.example.com', { headers: new Headers() });
export const d = () => new globalThis.FormData();
export const e = () => ({ status: 200, body: JSON.stringify(new Map()) });
export const f = async () => (await fetch('https://rp.example.com')).headers.get('Content-Type');
`;
    assert.deepEqual(findings(paths[0], source), [
      { line: 1, rule: 'framework-type' },
      { line: 2, rule: 'framework-type' },
      { line: 3, rule: 'framework-type' },
      { line: 3, rule: 'framework-type' },
      { line: 4, rule: 'framework-type' },
    ]);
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

  // The mappers take the values out of the request, so what a step reads is in its signature.
  it('rejects an import of the request of the provider and its answer, which only the handlers and the mappers take', () => {
    const source = `import type { ProviderRequest as Incoming, ProviderResponse } from '../../../http.js';
import { toResponse, type EndpointInput } from '../../handler.js';
export type { ProviderRequest } from '../../../http.js';
`;
    assert.deepEqual(findings(path, source), [
      { line: 1, rule: 'request-import' },
      { line: 1, rule: 'request-import' },
      { line: 2, rule: 'request-import' },
      { line: 3, rule: 'request-import' },
    ]);
    assert.deepEqual([`${HONO}/endpoints/serve.ts`, `${HONO}/endpoints/token/pipeline.ts`].map((file) => findings(file, source)), [[], []]);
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

  it('leaves the file of the framework, core, the test files and the files outside both trees alone', () => {
    const source = `import { Hono } from 'hono';
export function handle(c: any, request: Request): Response { throw new Error('x'); }
`;
    assert.deepEqual(
      [
        `${HONO}/hono.ts`,
        `${HONO}/core/client-auth.ts`,
        `${HONO}/endpoints/token/steps/fixture.test.ts`,
        `${NEXTJS}/token/route.ts`,
        `${NEXTJS}/_oidc-provider/nextjs.ts`,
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
      { line: 2, rule: 'framework-type' },
    ]);
  });
});

describe('a mapper', () => {
  const path = `${HONO}/endpoints/token/request.ts`;

  it('accepts a function that takes values out of the request with imports of types, and of the readers of a form', () => {
    const source = `
import type { TokenRequestInput } from './steps/parse-request.js';
import { type Other } from './other.js';
export type { TokenRequestInput } from './steps/parse-request.js';
import { formFieldOf, formOf, type ProviderRequest } from '../../http.js';
export async function tokenRequestOf(request: ProviderRequest): Promise<TokenRequestInput> {
  return { contentType: request.headers['content-type'] ?? null, body: formFieldOf(await formOf(request), 'body') };
}
`;
    assert.deepEqual(findings(path, source), []);
  });

  it('rejects a throw', () => {
    const source = `export function of(request: ProviderRequest): string {
  const value = request.headers.x;
  if (value === undefined) throw new Error('missing');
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
export async function of(request: ProviderRequest) { return (await import('./late.js')).of(request); }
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
export function of(request: ProviderRequest): string | null { return request.headers.x ?? null; }
`;
    assert.deepEqual(findings(path, source), [{ line: 1, rule: 'framework-import' }]);
  });
});

describe('the two trees', () => {
  const step = `import { parse } from './parse.js';\nexport function run(): string { return parse(); }\n`;
  const endpoint = (path) => `export const endpoint = defineEndpoint({\n  id: 'x',\n  path: '${path}',\n  steps: [],\n});\n`;

  it('accepts files that differ only in the extension of their relative imports', () => {
    const hono = new Map([['endpoints/token/steps/run.ts', step], ['endpoints/token/request.ts', step], ['endpoints/token/pipeline.ts', step]]);
    const nextjs = new Map([
      ['_oidc-provider/endpoints/token/pipeline.ts', step.replace("'./parse.js'", "'./parse'")],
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

  it('reports a pipeline and the call of a route that differ between the trees, but not a screen', () => {
    const files = ['endpoints/token/pipeline.ts', 'endpoints/serve.ts', 'endpoints/login/pages.tsx'];
    const hono = new Map(files.map((path) => [path, step]));
    const nextjs = new Map(files.map((path) => [`_oidc-provider/${path}`, step.replace('parse()', 'parse(1)')]));
    assert.deepEqual(
      lintTrees(hono, nextjs).map(({ path, rule }) => ({ path, rule })),
      [
        { path: `${NEXTJS}/_oidc-provider/endpoints/token/pipeline.ts`, rule: 'shared-file-differs' },
        { path: `${NEXTJS}/_oidc-provider/endpoints/serve.ts`, rule: 'shared-file-differs' },
      ],
    );
  });

  it('reports a shared file only the Next.js tree holds, but not its edge and its framework', () => {
    const hono = new Map([['app.ts', 'edge'], ['hono.ts', 'framework']]);
    const nextjs = new Map([
      ['_oidc-provider/transaction.ts', step],
      ['_oidc-provider/provider.ts', step],
      ['_oidc-provider/nextjs.ts', step],
      ['_oidc-provider/app.ts', step],
      ['token/route.ts', step],
    ]);
    assert.deepEqual(
      lintTrees(hono, nextjs).map(({ path, rule }) => ({ path, rule })),
      [{ path: `${NEXTJS}/_oidc-provider/transaction.ts`, rule: 'shared-file-unpaired' }],
    );
  });

  it('accepts an endpoint a route.ts or a page.tsx serves at its path, also in a route group', () => {
    const files = [['endpoints/token/endpoint.ts', '/token'], ['endpoints/login/endpoint.ts', '/login'], ['features/ciba/endpoints/ciba/endpoint.ts', '/ciba']];
    const hono = new Map(files.map(([path, url]) => [path, endpoint(url)]));
    const nextjs = new Map([
      ...files.map(([path, url]) => [`_oidc-provider/${path}`, endpoint(url)]),
      ['token/route.ts', ''],
      ['login/page.tsx', ''],
      ['(ciba)/ciba/route.ts', ''],
    ]);
    assert.deepEqual(lintTrees(hono, nextjs), []);
  });

  it('reports an endpoint no route.ts and no page.tsx of the Next.js tree serves', () => {
    const files = [['endpoints/jwks/endpoint.ts', '/.well-known/jwks.json'], ['features/ciba/endpoints/ciba/endpoint.ts', '/ciba']];
    const hono = new Map(files.map(([path, url]) => [path, endpoint(url)]));
    const nextjs = new Map([
      ...files.map(([path, url]) => [`_oidc-provider/${path}`, endpoint(url)]),
      // Neither a layout nor a path below the one of the endpoint serves it.
      ['ciba/layout.tsx', ''],
      ['(ciba)/ciba/approve/route.ts', ''],
      ['.well-known/openid-configuration/route.ts', ''],
    ]);
    assert.deepEqual(
      lintTrees(hono, nextjs).map(({ path, rule }) => ({ path, rule })),
      [
        { path: `${HONO}/endpoints/jwks/endpoint.ts`, rule: 'endpoint-missing' },
        { path: `${HONO}/features/ciba/endpoints/ciba/endpoint.ts`, rule: 'endpoint-missing' },
      ],
    );
  });

  it('reports a file under _oidc-provider/ with the name of a file of the App Router', () => {
    const nextjs = new Map([
      ['_oidc-provider/endpoints/login/page.tsx', ''],
      ['_oidc-provider/pages/layout.tsx', ''],
      ['_oidc-provider/endpoints/consent/pages.tsx', ''],
      ['_oidc-provider/pages/react-page.tsx', ''],
      ['login/page.tsx', ''],
    ]);
    assert.deepEqual(
      lintTrees(new Map(), nextjs).map(({ path, rule }) => ({ path, rule })),
      [
        { path: `${NEXTJS}/_oidc-provider/endpoints/login/page.tsx`, rule: 'app-router-name' },
        { path: `${NEXTJS}/_oidc-provider/pages/layout.tsx`, rule: 'app-router-name' },
      ],
    );
  });

  it('drops the .js of relative specifiers only', () => {
    assert.equal(
      normalizeImportExtensions("import a from './a.js';\nimport b from \"../b.js\";\nimport c from 'pkg/c.js';\nconst d = 'e.js';\n"),
      "import a from './a';\nimport b from \"../b\";\nimport c from 'pkg/c.js';\nconst d = 'e.js';\n",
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
