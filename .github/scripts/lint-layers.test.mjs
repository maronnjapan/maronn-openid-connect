import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ALLOWLIST_PATH, applyAllowlist, collectViolations, layerOf, lintSources } from './lint-layers.mjs';

const HONO = 'apps/hono/src/oidc-provider';
const NEXTJS = 'apps/nextjs/src/app';

/** The rule, path and line of each violation of the sources. */
function findings(sources) {
  return collectViolations(sources).map(({ path, line, rule }) => ({ path, line, rule }));
}

/** A Hono endpoint.ts that lists the ids of its steps. */
function honoEndpoint(path, ids) {
  return `export const endpoint = defineEndpoint({\n  id: 'x',\n  path: '${path}',\n  steps: [${ids.map((id) => `'${id}'`).join(', ')}],\n});\n`;
}

/** A Next.js endpoint.ts that lists its steps as objects. */
function nextjsEndpoint(path, ids) {
  const steps = ids.map((id) => `    { id: '${id}', consumes: [], produces: [] },`).join('\n');
  return `export const endpoint = defineEndpoint({\n  path: '${path}',\n  steps: [\n${steps}\n  ],\n});\n`;
}

describe('the layers of the two trees', () => {
  it('reads the edge, the mappers and the shared files of Hono from their paths', () => {
    const layers = Object.fromEntries([
      'endpoints/token/steps/parse-request.ts',
      'endpoints/token/pipeline.ts',
      'endpoints/token/endpoint.ts',
      'endpoints/token/request.ts',
      'endpoints/login/page.tsx',
      'endpoints/authorize/page.ts',
      'endpoints/handler.ts',
      'pages/respond.ts',
      'app.ts',
      'edge.ts',
      'session.ts',
      'db/index.ts',
      'db/kv/instance.ts',
      'db/kv/clients.ts',
      'features/feature.ts',
      'features/dpop/feature.ts',
      'features/dpop/request.ts',
      'features/dpop/nonce.ts',
    ].map((rel) => [rel, layerOf(`${HONO}/${rel}`)?.layer]));
    assert.deepEqual(layers, {
      'endpoints/token/steps/parse-request.ts': 'shared',
      'endpoints/token/pipeline.ts': 'edge',
      'endpoints/token/endpoint.ts': 'edge',
      'endpoints/token/request.ts': 'mapper',
      'endpoints/login/page.tsx': 'edge',
      'endpoints/authorize/page.ts': 'edge',
      'endpoints/handler.ts': 'edge',
      'pages/respond.ts': 'edge',
      'app.ts': 'edge',
      'edge.ts': 'edge',
      'session.ts': 'shared',
      'db/index.ts': 'edge',
      'db/kv/instance.ts': 'edge',
      'db/kv/clients.ts': 'shared',
      'features/feature.ts': 'edge',
      'features/dpop/feature.ts': 'edge',
      'features/dpop/request.ts': 'mapper',
      'features/dpop/nonce.ts': 'shared',
    });
    assert.equal(layerOf(`${HONO}/features/dpop/nonce.ts`).counterpart, `${NEXTJS}/_oidc-provider/features/dpop/nonce.ts`);
  });

  it('reads _oidc-provider/ like the Hono tree and the App Router files around it as the edge', () => {
    assert.deepEqual(layerOf(`${NEXTJS}/_oidc-provider/features/dpop/nonce.ts`), {
      tree: 'nextjs',
      layer: 'shared',
      counterpart: `${HONO}/features/dpop/nonce.ts`,
    });
    assert.deepEqual(
      ['provider.ts', 'http.ts', 'html.ts', 'error-view.tsx', 'endpoint.ts', 'db/sql/instance.ts', 'edge.ts', 'endpoints/token/request.ts', 'endpoints/login/screen.ts']
        .map((rel) => layerOf(`${NEXTJS}/_oidc-provider/${rel}`).layer),
      ['edge', 'edge', 'edge', 'edge', 'edge', 'edge', 'edge', 'mapper', 'shared'],
    );
    assert.deepEqual(layerOf(`${NEXTJS}/token/route.ts`), { tree: 'nextjs', layer: 'edge' });
    assert.deepEqual(
      ['token/endpoint.ts', 'consent/page.tsx', 'login/error.tsx', 'login/session.ts', 'login/request.ts']
        .map((rel) => layerOf(`${NEXTJS}/${rel}`).layer),
      ['edge', 'edge', 'edge', 'shared', 'mapper'],
    );
    assert.equal(layerOf(`${NEXTJS}/login/actions.ts`, "// The login form.\n'use server';\nexport async function submit() {}").layer, 'edge');
    assert.equal(layerOf(`${NEXTJS}/login/actions.ts`, "export const label = 'use server';").layer, 'shared');
  });

  // Next.js renders no React from a Route Handler: the screens a Route Handler answers with are the HTML of screens.ts, the views of Next.js.
  it('reads the screens of the Route Handlers as the edge, and a screens.ts of the shared roots as the shared side', () => {
    assert.deepEqual(
      ['(ciba)/ciba/screens.ts', '(device-authorization-grant)/device/screens.ts', '(rp-initiated-logout)/logout/screens.ts']
        .map((rel) => layerOf(`${NEXTJS}/${rel}`)),
      Array.from({ length: 3 }, () => ({ tree: 'nextjs', layer: 'edge' })),
    );
    assert.deepEqual(
      [`${HONO}/features/ciba/screens.ts`, `${NEXTJS}/_oidc-provider/features/ciba/screens.ts`].map((path) => layerOf(path).layer),
      ['shared', 'shared'],
    );
  });

  it('leaves tests, test helpers, declarations and the files outside the two trees alone', () => {
    for (const path of [
      `${HONO}/endpoints/token/steps/parse-request.test.ts`,
      `${HONO}/endpoints/token/test-helpers.ts`,
      `${HONO}/features/dpop/__tests__/fixture.ts`,
      `${NEXTJS}/_oidc-provider/env.d.ts`,
      `${NEXTJS}/_oidc-provider/README.md`,
      'apps/hono/src/app.ts',
      'packages/core/src/client-jwks-uri.ts',
    ]) assert.equal(layerOf(path), undefined, path);
  });
});

describe('shared files keep the frameworks out', () => {
  it('rejects every way a shared file can refer to hono or next', () => {
    const source = `import { Hono } from 'hono';
import type { Context } from 'hono';
import { cookies } from 'next/headers';
export { NextResponse } from 'next/server';
type Ctx = import('hono').Context;
const navigation = await import('next/navigation');
import { serve } from '@hono/node-server';
import { parse } from '@maronn-openid-connect/core';
import { nonce } from './nonce.js';
`;
    assert.deepEqual(
      findings([{ path: `${HONO}/features/dpop/server-nonce.ts`, source }]).map(({ line, rule }) => `${line} ${rule}`),
      [1, 2, 3, 4, 5, 6, 7].map((line) => `${line} shared-imports-framework`),
    );
  });

  it('lets the edge import them', () => {
    const source = "import { Hono } from 'hono';\nimport { NextResponse } from 'next/server';\n";
    assert.deepEqual(findings([
      { path: `${HONO}/endpoints/token/pipeline.ts`, source },
      { path: `${NEXTJS}/_oidc-provider/http.ts`, source },
      { path: `${NEXTJS}/token/route.ts`, source },
    ]), []);
  });

  it('rejects an any context and the request and response types in the signatures of shared functions', () => {
    const source = `export function step(c: any, value: string): void {}
export async function respond(request: Request): Promise<Response> { return new Response(); }
interface Edge { session(request: NextRequest): void; (cx: any): void }
type Reader = (headers: Headers) => string;
const handlers = { submit: (form: FormData) => form };
export function qualified(response: globalThis.Response): void {}
export function isResponse(value: unknown): value is Response { return true; }
export function framework(c: Context, w: WebContext): NextResponse { return w.res; }
`;
    const result = collectViolations([{ path: `${HONO}/features/dpop/server-nonce.ts`, source }]);
    assert.deepEqual(result.map(({ line, rule }) => `${line} ${rule}`), [
      '1 shared-signature-framework',
      '2 shared-signature-framework',
      '3 shared-signature-framework',
      '3 shared-signature-framework',
      '4 shared-signature-framework',
      '5 shared-signature-framework',
      '6 shared-signature-framework',
      '7 shared-signature-framework',
      '8 shared-signature-framework',
    ]);
    assert.match(result[0].message, /^step takes c: any;/);
    assert.match(result[1].message, /^respond takes request: Request, returns Response;/);
    assert.match(result[2].message, /^session takes request: NextRequest;/);
    assert.match(result[4].message, /^Reader takes headers: Headers;/);
    assert.match(result[5].message, /^submit takes form: FormData;/);
    assert.match(result[8].message, /^framework takes c: Context, takes w: WebContext, returns NextResponse;/);
  });

  it('accepts typed dependencies, the fetch of an outgoing request and descriptions of the response', () => {
    const source = `import type { EndpointResponse, ResponseHeaders } from '../../endpoints/response.js';
export async function step(deps: ProviderDependencies, input: TokenRequestInput, fetchImpl: typeof fetch): Promise<EndpointResponse> {
  const response = await fetchImpl('https://example.com');
  return { status: 200, body: await response.text() };
}
export function addNonce(responseHeaders: ResponseHeaders, value: unknown): void {}
`;
    assert.deepEqual(findings([{ path: `${HONO}/features/dpop/server-nonce.ts`, source }]), []);
  });

  it('leaves the signatures of the edge and of the mappers alone', () => {
    const source = 'export async function handle(c: any, request: Request): Promise<Response> { return new Response(); }\n';
    assert.deepEqual(findings([
      { path: `${HONO}/endpoints/handler.ts`, source },
      { path: `${HONO}/endpoints/token/request.ts`, source: 'export function tokenRequestOf(request: Request): { body: string | null } { return { body: null }; }\n' },
      { path: `${NEXTJS}/_oidc-provider/provider.ts`, source },
    ]), []);
  });
});

describe('mappers only take the values out of the request', () => {
  it('accepts type-only imports and a mapper that returns null for what it cannot read', () => {
    const source = `import type { TokenRequestInput } from './steps/parse-request.js';
import { type DpopRequestInput, type Other } from '../../features/dpop/request.js';
export type { TokenRequestInput } from './steps/parse-request.js';
export async function tokenRequestOf(request: Request): Promise<TokenRequestInput> {
  return { contentType: request.headers.get('Content-Type'), body: await request.text().catch(() => null) };
}
`;
    assert.deepEqual(findings([{ path: `${HONO}/endpoints/token/request.ts`, source }]), []);
  });

  it('rejects the values a mapper imports and the errors it throws', () => {
    const source = `import { parseTokenRequest } from './steps/parse-request.js';
import { type A, b } from './values.js';
import './side-effect.js';
export { parse } from './parse.js';
export * from './all.js';
export async function tokenRequestOf(request: Request) {
  const { check } = await import('./check.js');
  if (request.method !== 'POST') throw new Error('method');
  return { body: await request.text() };
}
`;
    assert.deepEqual(findings([{ path: `${NEXTJS}/_oidc-provider/endpoints/token/request.ts`, source }]).map(({ line, rule }) => `${line} ${rule}`), [
      '1 mapper-imports-value',
      '2 mapper-imports-value',
      '3 mapper-imports-value',
      '4 mapper-imports-value',
      '5 mapper-imports-value',
      '7 mapper-imports-value',
      '8 mapper-throws',
    ]);
  });
});

describe('the endpoints both trees serve run the same steps', () => {
  it('accepts the same ids in the same order, the features and the consumed values of Next.js aside', () => {
    const ids = ['parse-request', 'authenticate-client', 'respond', 'respond-error'];
    assert.deepEqual(findings([
      { path: `${HONO}/endpoints/token/endpoint.ts`, source: honoEndpoint('/token', ids) },
      { path: `${NEXTJS}/token/endpoint.ts`, source: nextjsEndpoint('/token', ids).replace("{ id: 'authenticate-client'", "{ id: 'authenticate-client', feature: 'dpop'") },
      { path: `${HONO}/features/ciba/endpoints/ciba/endpoint.ts`, source: honoEndpoint('/ciba', ['prepare-device']) },
    ]), []);
  });

  it('reports the first step that differs at the Next.js endpoint.ts', () => {
    const result = collectViolations([
      { path: `${HONO}/endpoints/userinfo/endpoint.ts`, source: honoEndpoint('/userinfo', ['parse-access-token', 'respond']) },
      { path: `${NEXTJS}/userinfo/endpoint.ts`, source: nextjsEndpoint('/userinfo', ['load-signing-keys', 'parse-access-token', 'respond']) },
      { path: `${HONO}/endpoints/token/endpoint.ts`, source: honoEndpoint('/token', ['parse-request', 'respond']) },
      { path: `${NEXTJS}/token/endpoint.ts`, source: nextjsEndpoint('/token', ['parse-request']) },
    ]);
    assert.deepEqual(result.map(({ path, line, rule }) => ({ path, line, rule })), [
      { path: `${NEXTJS}/userinfo/endpoint.ts`, line: 3, rule: 'steps-differ' },
      { path: `${NEXTJS}/token/endpoint.ts`, line: 3, rule: 'steps-differ' },
    ]);
    assert.match(result[0].message, /from step 1 \(load-signing-keys here, parse-access-token there\)/);
    assert.match(result[1].message, /from step 2 \(none here, respond there\)/);
  });
});

describe('a shared file has one content in both trees', () => {
  it('accepts copies that differ only in the .js of relative imports', () => {
    const hono = "import { nonce } from './nonce.js';\nimport type { Jwk } from '../jwk.js';\nimport { decodeJwt } from 'jose';\nexport const value = nonce;\n";
    const nextjs = "import { nonce } from './nonce';\nimport type { Jwk } from '../jwk';\nimport { decodeJwt } from 'jose';\nexport const value = nonce;\n";
    assert.deepEqual(findings([
      { path: `${HONO}/features/dpop/resource.ts`, source: hono },
      { path: `${NEXTJS}/_oidc-provider/features/dpop/resource.ts`, source: nextjs },
    ]), []);
  });

  it('reports the first line that differs at the Next.js copy, for shared files and mappers', () => {
    const hono = "import { nonce } from './nonce.js';\nexport const value = nonce;\n";
    const result = findings([
      { path: `${HONO}/features/dpop/resource.ts`, source: hono },
      { path: `${NEXTJS}/_oidc-provider/features/dpop/resource.ts`, source: "import { nonce } from './nonce';\nexport const value = nonce + 1;\n" },
      { path: `${HONO}/features/dpop/config.ts`, source: hono },
      { path: `${NEXTJS}/_oidc-provider/features/dpop/config.ts`, source: `${hono.replace(/\.js'/g, "'")}// one more line\n` },
      { path: `${HONO}/features/dpop/request.ts`, source: 'export type A = 1;\n' },
      { path: `${NEXTJS}/_oidc-provider/features/dpop/request.ts`, source: 'export type A = 2;\n' },
      { path: `${HONO}/features/dpop/only-in-hono.ts`, source: hono },
    ]);
    assert.deepEqual(result, [
      { path: `${NEXTJS}/_oidc-provider/features/dpop/resource.ts`, line: 2, rule: 'shared-file-differs' },
      { path: `${NEXTJS}/_oidc-provider/features/dpop/config.ts`, line: 3, rule: 'shared-file-differs' },
      { path: `${NEXTJS}/_oidc-provider/features/dpop/request.ts`, line: 1, rule: 'shared-file-differs' },
    ]);
  });

  it('lets the edge of the two trees differ', () => {
    assert.deepEqual(findings([
      { path: `${HONO}/features/dpop/feature.ts`, source: 'export const feature = 1;\n' },
      { path: `${NEXTJS}/_oidc-provider/features/dpop/feature.ts`, source: 'export const feature = 2;\n' },
      { path: `${HONO}/db/sql/instance.ts`, source: 'export const db = 1;\n' },
      { path: `${NEXTJS}/_oidc-provider/db/sql/instance.ts`, source: 'export const db = 2;\n' },
    ]), []);
  });
});

describe('the allowlist only shrinks', () => {
  const violations = [
    { path: `${HONO}/endpoints/userinfo/steps/respond.ts`, line: 27, rule: 'shared-signature-framework', message: 'respondUserInfo takes c: any' },
    { path: `${NEXTJS}/login/session.ts`, line: 6, rule: 'shared-imports-framework', message: 'imports next/headers' },
  ];

  it('drops the violations of a listed file and rule, and keeps those of other rules', () => {
    const result = applyAllowlist(violations, {
      'shared-signature-framework': [`${HONO}/endpoints/userinfo/steps/respond.ts`],
      'shared-file-differs': [],
    });
    assert.deepEqual(result.map(({ path, rule }) => `${path} ${rule}`), [`${NEXTJS}/login/session.ts shared-imports-framework`]);
  });

  it('fails on an entry whose file keeps to its rule now, at its line of the list', () => {
    const allowlist = {
      'shared-signature-framework': [`${HONO}/endpoints/userinfo/steps/respond.ts`, `${HONO}/endpoints/userinfo/steps/resolve-claims.ts`],
      'shared-imports-framework': [`${NEXTJS}/login/session.ts`],
    };
    const result = applyAllowlist(violations, allowlist, JSON.stringify(allowlist, null, 2));
    assert.deepEqual(result.map(({ path, line, rule }) => ({ path, line, rule })), [{ path: ALLOWLIST_PATH, line: 4, rule: 'allowlist-stale' }]);
    assert.match(result[0].message, /resolve-claims\.ts keeps to shared-signature-framework now/);
  });

  it('fails on a rule the lint does not know', () => {
    const allowlist = { 'shared-file-differs': [], 'shared-anything': [`${NEXTJS}/login/session.ts`] };
    const result = applyAllowlist([], allowlist, JSON.stringify(allowlist, null, 2));
    assert.deepEqual(result.map(({ line, rule }) => ({ line, rule })), [{ line: 3, rule: 'allowlist-unknown-rule' }]);
  });

  it('applies the list to the violations of the sources', () => {
    const sources = [{ path: `${NEXTJS}/login/session.ts`, source: "import { cookies } from 'next/headers';\n" }];
    assert.deepEqual(lintSources(sources, { 'shared-imports-framework': [`${NEXTJS}/login/session.ts`] }), []);
    assert.deepEqual(lintSources(sources).map(({ rule }) => rule), ['shared-imports-framework']);
  });
});
