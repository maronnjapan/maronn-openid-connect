/**
 * The relations of a small repository laid out as this one: core inside the
 * source hono, a source nextjs that re-exports it, and a library in a package
 * the source imports by its name.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readRelations, readSteps, rootModules, type CodeRelations } from '../project.js';
import { readRoots, type AnalysisRoot, type ExtractionDefinition } from '../roots.js';

const DEFINITION: ExtractionDefinition = {
  sources: {
    hono: { directory: '../../apps/hono/src', include: ['oidc-provider'], exclude: ['\\.test\\.ts$'] },
    nextjs: { directory: '../../apps/nextjs/src', include: ['app'], exclude: [] },
  },
  libraries: {
    core: { directory: '../../apps/hono/src/oidc-provider/core', exclude: ['\\.test\\.ts$'] },
    login: { package: '@test/login', directory: '../login/src', exclude: [] },
  },
  frameworks: {},
};

const TSCONFIG = JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'bundler', strict: true, noEmit: true, types: [] }, include: ['src/**/*'] });

const FILES: Record<string, string> = {
  'apps/hono/tsconfig.json': TSCONFIG,
  'apps/nextjs/tsconfig.json': TSCONFIG,
  'packages/login/tsconfig.json': TSCONFIG,
  'packages/login/package.json': JSON.stringify({ exports: { '.': { types: './dist/index.d.ts' } } }),
  'packages/login/src/index.ts': "export { verifyLogin } from './verify';\n",
  'packages/login/src/verify.ts': 'export function verifyLogin(): boolean {\n  return true;\n}\n',
  'apps/hono/src/oidc-provider/core/hash.ts': 'export function sha256(value: string): string {\n  return value;\n}\n',
  'apps/hono/src/oidc-provider/core/secret.ts': [
    "import { sha256 } from './hash';",
    'export function verifySecret(presented: string): string {',
    '  const label = "compare()"; // compare(): a comment and a string with a call.',
    '  return label + sha256(presented);',
    '}',
  ].join('\n'),
  'apps/hono/src/oidc-provider/core/index.ts': "export { verifySecret } from './secret';\n",
  'apps/hono/src/oidc-provider/core/secret.test.ts': "import { verifySecret } from './secret';\nfunction check() { verifySecret(''); }\n",
  'apps/hono/src/oidc-provider/store.ts': 'export interface TokenStorage {\n  /** Keep a token. */\n  set(token: string): void;\n}\n',
  'apps/hono/src/oidc-provider/db/stores.ts': [
    "import type { TokenStorage } from '../store';",
    'function write(token: string): void {}',
    'export function createStores(): { tokens: TokenStorage } {',
    '  return { tokens: { set(token) { write(token); } } };',
    '}',
  ].join('\n'),
  'apps/hono/src/oidc-provider/step.ts': [
    "import { verifyLogin } from '@test/login';",
    "import { verifySecret } from './core/index.js';",
    "import type { TokenStorage } from './store';",
    'function partsOf(token: string): { token: string } {',
    '  return { token };',
    '}',
    'export function runStep(tokens: TokenStorage, token: string): { token: string; ok: boolean } {',
    '  verifySecret(token);',
    '  tokens.set(token);',
    '  return { ...partsOf(token), ok: verifyLogin() };',
    '}',
  ].join('\n'),
  'apps/hono/src/oidc-provider/endpoints/token/steps/respond.ts': [
    'declare function step(meta: object): object;',
    "export const meta = step({ id: 'respond', function: 'respond', label: 'Respond' });",
    'export function respond(value: string): string { return value; }',
  ].join('\n'),
  'apps/hono/src/oidc-provider/features/x/endpoints/other/steps/answer.ts': [
    'declare function step(meta: object): object;',
    "export { respond } from '../../../../../endpoints/token/steps/respond';",
    "export const meta = step({ id: 'answer', function: 'respond', label: 'Answer' });",
  ].join('\n'),
  'apps/hono/src/oidc-provider/endpoints/token/pipeline.ts': [
    "import { respond } from './steps/respond';",
    'export function run(value: string): string {',
    "  if (value === '') return respond('empty');",
    '  return respond(value);',
    '}',
  ].join('\n'),
  'apps/nextjs/src/app/core/index.ts': "export * from '../../../../hono/src/oidc-provider/core';\n",
  'apps/nextjs/src/app/route.ts': "import { verifySecret } from './core';\nexport function POST(): string {\n  return verifySecret('');\n}\n",
};

describe('readRelations', () => {
  let repository = '';
  let roots: AnalysisRoot[] = [];
  let read: CodeRelations = { relations: new Map(), members: new Map(), steps: new Map(), stepFunctions: new Map() };

  beforeAll(() => {
    repository = mkdtempSync(join(tmpdir(), 'code-graph-project-'));
    for (const [path, text] of Object.entries(FILES)) {
      mkdirSync(dirname(join(repository, path)), { recursive: true });
      writeFileSync(join(repository, path), text);
    }
    roots = readRoots(repository, DEFINITION);
    read = readRelations({ repository, roots, paragraph: (text) => text });
  });

  afterAll(() => {
    rmSync(repository, { recursive: true, force: true });
  });

  it('should give a file of core to core, and no test to a root', () => {
    expect(Object.fromEntries(rootModules(repository, roots))).toEqual({
      core: ['hash.ts', 'index.ts', 'secret.ts'],
      login: ['index.ts', 'verify.ts'],
      hono: ['oidc-provider/db/stores.ts', 'oidc-provider/endpoints/token/pipeline.ts', 'oidc-provider/endpoints/token/steps/respond.ts', 'oidc-provider/features/x/endpoints/other/steps/answer.ts', 'oidc-provider/step.ts', 'oidc-provider/store.ts'],
      nextjs: ['app/core/index.ts', 'app/route.ts'],
    });
  });

  it('should resolve calls through relative imports, a barrel, a package name and a spread, in the order of the code', () => {
    expect(read.relations.get('hono:oidc-provider/step.ts#runStep')).toEqual([
      'core:secret.ts#verifySecret',
      'hono:oidc-provider/store.ts#TokenStorage.set',
      'hono:oidc-provider/step.ts#partsOf',
      'login:verify.ts#verifyLogin',
    ]);
  });

  it('should resolve a call of the other source to core through its re-export', () => {
    expect(read.relations.get('nextjs:app/route.ts#POST')).toEqual(['core:secret.ts#verifySecret']);
  });

  it('should skip calls in comments and strings', () => {
    expect(read.relations.get('core:secret.ts#verifySecret')).toEqual(['core:hash.ts#sha256']);
  });

  it('should give a member the places that implement it, with what they call', () => {
    expect(read.members.get('hono:oidc-provider/store.ts#TokenStorage.set')).toEqual({
      id: 'hono:oidc-provider/store.ts#TokenStorage.set',
      type: 'TokenStorage',
      member: 'set',
      summary: 'Keep a token.',
      package: 'hono',
      module: 'oidc-provider/store.ts',
      line: 3,
      implementations: [{
        id: 'hono:oidc-provider/db/stores.ts#createStores/TokenStorage.set',
        function: 'hono:oidc-provider/db/stores.ts#createStores',
        file: 'hono:oidc-provider/db/stores.ts',
        start: 4,
        end: 4,
        calls: ['hono:oidc-provider/db/stores.ts#write'],
      }],
    });
  });

  it('should give the lines of the steps of a pipeline, by its file', () => {
    expect([...read.steps]).toEqual([['hono:oidc-provider/endpoints/token/pipeline.ts', [{ id: 'respond', start: 3, end: 3 }, { id: 'respond', start: 4, end: 4 }]]]);
  });

  it('should name the function a step runs from the file of another step', () => {
    expect([...read.stepFunctions]).toEqual([['hono:oidc-provider/features/x/endpoints/other/steps/answer.ts#respond', 'hono:oidc-provider/endpoints/token/steps/respond.ts#respond']]);
  });

  it('should read the steps alone by the path of their file, with the statements they cannot be cut at', () => {
    expect([...readSteps(repository, roots)]).toEqual([
      [
        'apps/hono/src/oidc-provider/endpoints/token/pipeline.ts',
        {
          steps: [{ id: 'respond', start: 3, end: 3 }, { id: 'respond', start: 4, end: 4 }],
          problems: [{ line: 3, rule: 'step-shares-its-line', steps: ['respond'] }],
        },
      ],
    ]);
  });

  it('should read the text of an overlay instead of the file on disk', () => {
    const path = 'apps/hono/src/oidc-provider/core/secret.ts';
    const overlay = new Map([[join(repository, path), 'export function verifySecret(presented: string): string {\n  return presented;\n}\n']]);
    expect(readRelations({ repository, roots, overlay, paragraph: (text) => text }).relations.get('core:secret.ts#verifySecret')).toEqual([]);
  });
});
