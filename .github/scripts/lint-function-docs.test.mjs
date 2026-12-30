import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isCode, isSpecOnlyLine, lintSource } from './lint-function-docs.mjs';

/** The rules a source breaks, with the words the comments file has for its declarations (name → text). */
const rules = (path, source, sections = {}) => [...lintSource({ path, source, docs: new Map(Object.entries(sections)) })].map((v) => v.rule);

describe('lintSource', () => {
  describe('function-doc', () => {
    it('should accept an exported function with words in the comments file', () => {
      assert.deepEqual(rules('packages/core/src/a.ts', 'export function parse(): void {}\n', { parse: 'Parse the request.' }), []);
    });

    it('should report an exported function without words', () => {
      assert.deepEqual(rules('packages/core/src/a.ts', 'export function parse(): void {}\n'), ['function-doc']);
      assert.deepEqual(rules('packages/core/src/a.ts', 'export function parse(): void {}\n', { other: 'Parse.' }), ['function-doc']);
    });

    it('should report words without a text', () => {
      assert.deepEqual(rules('packages/core/src/a.ts', 'export function parse(): void {}\n', { parse: '' }), ['function-doc']);
    });

    it('should not take a JSDoc in the code for the words', () => {
      assert.deepEqual(rules('packages/core/src/a.ts', '/** Parse the request. */\nexport function parse(): void {}\n'), ['function-doc']);
    });

    it('should report words that start with a tag', () => {
      assert.deepEqual(rules('packages/core/src/a.ts', 'export function parse(a: string): void {}\n', { parse: '@spec RFC 6749 §3.2' }), ['function-doc']);
    });

    it('should require the words of a Route Handler method and of a React component, not of a default export', () => {
      assert.deepEqual(rules('apps/nextjs/src/app/token/route.ts', 'export async function POST(request: Request): Promise<Response> {}\n'), ['function-doc']);
      assert.deepEqual(rules('apps/nextjs/src/app/_oidc-provider/error-view.tsx', 'export function ErrorView(): null { return null; }\n'), ['function-doc']);
      assert.deepEqual(rules('apps/nextjs/src/app/login/error.tsx', 'export default function LoginError(): null { return null; }\n'), []);
    });

    it('should require the words of a function that is not exported', () => {
      assert.deepEqual(rules('packages/core/src/a.ts', 'function helper(): void {}\n'), ['function-doc']);
      assert.deepEqual(rules('packages/core/src/a.ts', 'function splitScope(scope: string): string[] { return scope.split(" "); }\n', { splitScope: 'Split the scope into its values.' }), []);
    });

    it('should ask once for the signatures of an overload set', () => {
      const source = 'export function parse(a: string): string;\nexport function parse(a: number): number;\nexport function parse(a: unknown): unknown { return a; }\n';
      assert.deepEqual(rules('packages/core/src/a.ts', source), ['function-doc']);
      assert.deepEqual(rules('packages/core/src/a.ts', source, { parse: 'Parse the value.' }), []);
    });

    it('should not check a test file, nor a declaration inside a string or a nested one', () => {
      assert.deepEqual(rules('packages/core/src/a.test.ts', 'export function parse(): void {}\n'), []);
      assert.deepEqual(rules('packages/core/src/a.ts', "const text = '\\\nfunction quoted(): void {}\\\n';\n"), []);
      assert.deepEqual(rules('packages/core/src/a.ts', 'export function outer(): void {\n  function inner(): void {}\n  inner();\n}\n', { outer: 'Outer.' }), []);
    });
  });

  describe('summary-numbering', () => {
    it('should report a summary that numbers the function as a step', () => {
      assert.deepEqual(rules('packages/core/src/a.ts', 'export function extract(): void {}\n', { extract: 'ステップ 1: 資格情報を抽出する' }), ['summary-numbering']);
      assert.deepEqual(rules('packages/core/src/a.ts', 'export function resolve(): void {}\n', { resolve: 'prompt=none Step 2: resolve the session' }), ['summary-numbering']);
    });
  });

  describe('spec-tag', () => {
    it('should report a line of the text that names only specifications', () => {
      assert.deepEqual(rules('packages/core/src/a.ts', 'export function verify(): void {}\n', { verify: 'Verify the secret.\nOAuth 2.1 Section 7.4.1 / RFC 6749 Section 10.10' }), ['spec-tag']);
    });

    it('should accept the specification as @spec tags and in a sentence', () => {
      assert.deepEqual(rules('packages/core/src/a.ts', 'export function verify(): void {}\n', { verify: 'Verify the secret in constant time (RFC 6749 §10.10 asks for it).\n\n@spec OAuth 2.1 §7.4.1' }), []);
    });
  });

  describe('step-calls', () => {
    const file = (meta) => `${meta}\n\nexport function doIt(): void {}\n`;
    const found = (path, meta) => rules(path, file(meta), { doIt: 'Do it.' });

    it('should report calls in the meta of a step, of a function and of a member', () => {
      assert.deepEqual(found('apps/hono/src/oidc-provider/endpoints/token/steps/x.ts', "export const meta = step({\n  id: 'x',\n  calls: ['verifyClientSecret'],\n  produces: [],\n});"), ['step-calls']);
      assert.deepEqual(found('apps/nextjs/src/app/_oidc-provider/endpoints/token/steps/x.ts', "export const meta = step({\n  id: 'x',\n  calls: ['consentResolver.recordGrant'],\n});"), ['step-calls']);
    });

    it('should report calls in a contribution of a feature', () => {
      assert.deepEqual(found('apps/hono/src/oidc-provider/features/x/steps.ts', "export const contributions = [\n  contribute({\n    step: 'issue',\n    consumes: ['grant'],\n  }),\n  contribute({\n    step: 'x',\n    calls: ['store.set'],\n  }),\n];"), ['step-calls']);
    });

    it('should report every way of writing them', () => {
      for (const meta of [
        "export const meta = step({ id: 'x', calls: ['a.b'] });",
        "export const contributions = [contribute({ step: 'issue' }), contribute({ step: 'x', 'calls': ['a.b'] })];",
        "const calls = ['a.b'];\nexport const meta = step({\n  id: 'x',\n  calls,\n});",
        "export const meta = step({\n  id: 'x', // the step\n  // [^x.1]\n  calls: ['a.b'],\n});",
        "export const contribution = contribute(\n  {\n    step: 'x',\n    calls: ['a.b'],\n  },\n);",
      ]) {
        assert.deepEqual(found('apps/hono/src/oidc-provider/features/x/steps.ts', meta), ['step-calls'], meta);
      }
    });

    it('should accept a meta and a contribution without calls, and a property of that name elsewhere', () => {
      assert.deepEqual(found('apps/hono/src/oidc-provider/endpoints/token/steps/x.ts', "export const meta = step({\n  id: 'x',\n  produces: [],\n});\n\nexport const other = { calls: 1 };"), []);
      assert.deepEqual(found('apps/hono/src/oidc-provider/features/x/steps.ts', "export const contributed = contribute({\n  step: 'x',\n});"), []);
      assert.deepEqual(found('apps/hono/src/oidc-provider/features/x/steps.ts', "export const contributed = contribute({ step: 'x' });\nexport const other = make({\n  calls: 1,\n});"), []);
    });
  });
});

describe('isSpecOnlyLine', () => {
  it('should recognise a line of specification references', () => {
    assert.equal(isSpecOnlyLine('OIDC Core 1.0 §3.1.3.6 / §12.1'), true);
    assert.equal(isSpecOnlyLine('OAuth 2.1 Section 2.3 / OIDC Core 1.0 Section 9'), true);
    assert.equal(isSpecOnlyLine('RFC 7636'), true);
  });

  it('should not take a sentence that names a specification for one', () => {
    assert.equal(isSpecOnlyLine('RFC 6749 §4.1.3: client_id があることを確かめる。'), false);
    assert.equal(isSpecOnlyLine(''), false);
  });
});

describe('isCode', () => {
  it('should tell code from comments and strings', () => {
    const source = "// function a() {}\nconst s = 'function b() {}';\nfunction c() {}\n";
    assert.equal(isCode(source, source.indexOf('function a')), false);
    assert.equal(isCode(source, source.indexOf('function b')), false);
    assert.equal(isCode(source, source.indexOf('function c')), true);
  });
});
