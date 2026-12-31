import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { readRoots } from '@maronn-openid-connect/code-graph';
import { loadCli, type Cli } from '../cli.js';
import { changesOf, functionTextsOf, readGenerated, type CodeFunction, type GeneratedCode } from '../generated.js';

/** The repository itself, read as the build of the map reads it (it needs the built CLI). */
const repository = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
let cli: Cli;
let code: GeneratedCode;
beforeAll(async () => {
  cli = await loadCli(resolve(repository, 'packages/cli/dist'));
  code = readGenerated({ repository, roots: readRoots(repository, cli.definition), cli });
});

/** The code of a function of a generated file or of the CLI. */
function codeOf(entry: CodeFunction | undefined): string {
  const lines = code.texts.get(`${entry?.root}:${entry?.module}`)?.split('\n') ?? [];
  return entry === undefined ? '' : lines.slice(entry.start - 1, entry.end).join('\n');
}

describe('functionTextsOf', () => {
  it('should read a function up to the brace that closes it, whatever its parameters and its strings hold', () => {
    const source = [
      'const before = 1;',
      'export function one(input: {',
      '  a: string;',
      '}): string {',
      '  return `',
      '}',
      '`;',
      '}',
      '',
      'function two(): void {}',
      'export function three(a: string): string;',
      'export function three(a: string, b?: string): string {',
      '  return a + b;',
      '}',
    ].join('\n');
    const texts = functionTextsOf(source, cli.codeMaskOf);
    expect([...texts.keys()]).toEqual(['one', 'two', 'three']);
    expect(texts.get('one')?.split('\n')).toHaveLength(7);
    expect(texts.get('two')).toBe('function two(): void {}');
    expect(texts.get('three')?.split('\n')).toHaveLength(4);
  });
});

describe('changesOf', () => {
  it('should give each function only the changes that touched its code', () => {
    const [first, second, third] = [
      "import { a } from './a.js';\nfunction one() {\n  a();\n}\nfunction two() {\n  a();\n}\n",
      "import { a } from './b.js';\nfunction one() {\n  a();\n}\nfunction two() {\n  a();\n}\n",
      "import { a } from './b.js';\nfunction one() {\n  a();\n}\nfunction two() {\n}\n",
    ] as const;
    const changes = changesOf({ content: third, changedBy: [{ function: 'cli:x.ts#move', before: first }, { function: 'cli:x.ts#cut', before: second }] }, cli.codeMaskOf);
    expect(Object.fromEntries(changes)).toEqual({ one: [], two: ['cli:x.ts#cut'] });
  });
});

describe('the generated code of the repository', () => {
  it.each([
    { root: 'generated-hono', source: 'hono:oidc-provider/' },
    { root: 'generated-nextjs', source: 'nextjs:app/_oidc-provider/' },
  ])('should lead from the undefined mutualTls of $root to the call it replaces and to the function that replaced it', ({ root, source }) => {
    const token = [...code.generated.values()].find((entry) => entry.root === root && entry.module.endsWith('endpoints/token/pipeline.ts') && codeOf(entry).includes('const mutualTls = undefined;'));
    expect(token?.source).toBe(`${source}endpoints/token/pipeline.ts#token`);
    expect(token?.changedBy).toEqual(['cli:generate.ts#transformPipeline']);
    expect(functionTextsOf(readApp(token?.source ?? ''), cli.codeMaskOf).get('token')).toContain('await authenticateMtlsTokenClient(');
    expect(codeOf(code.cli.get('cli:generate.ts#transformPipeline'))).toContain('export function transformPipeline(');
  });

  it('should find the file of the apps of every generated file but the ones the CLI writes itself', () => {
    const own = [...code.texts.keys()].filter((id) => id.startsWith('generated-') && !code.sources.has(id));
    expect(own).toEqual([
      'generated-hono:step-values.ts',
      'generated-hono:steps.config.ts',
      'generated-nextjs:_oidc-provider/step-values.ts',
      'generated-nextjs:_oidc-provider/steps.config.ts',
    ]);
    expect(code.sources.get('generated-hono:core/client-auth.ts')).toBe('core:client-auth.ts');
    expect(code.sources.get('generated-nextjs:_oidc-provider/core/client-auth.ts')).toBe('core:client-auth.ts');
    expect(code.sources.get('generated-hono:db/stores.ts')).toBe('hono:oidc-provider/db/memory/stores.ts');
  });

  it('should have every function of the apps a generated function is made from', () => {
    const missing = [...code.generated.values()].filter((entry) => entry.source !== undefined && cli.catalog[entry.source] === undefined).map((entry) => `${entry.id} ← ${entry.source}`);
    expect(missing).toEqual([]);
  });

  it('should change only the pipelines and write only the functions of step-values.ts', () => {
    for (const root of ['generated-hono', 'generated-nextjs']) {
      const changed = [...code.generated.values()].filter((entry) => entry.root === root && entry.changedBy.length > 0);
      expect(new Set(changed.map((entry) => entry.module.split('/').at(-1))), root).toEqual(new Set(['pipeline.ts', 'step-values.ts']));
      expect(changed.filter((entry) => entry.source === undefined).map((entry) => entry.name), root).toEqual(['defineSteps', 'runSteps', 'checkedResponse']);
    }
  });

  it('should resolve the calls of the generated code and of the CLI to functions of their own', () => {
    const called = code.generated.get('generated-hono:endpoints/token/steps/persist-access-token.ts#persistAccessToken');
    expect(called?.relations).toEqual(['generated-hono:store.ts#AccessTokenStorage.set', 'generated-hono:token-binding.ts#accessTokenRecordOf']);
    expect(code.members.get('generated-hono:store.ts#AccessTokenStorage.set')?.implementations?.map((place) => place.file)).toEqual(['generated-hono:db/stores.ts']);
    expect(code.cli.get('cli:generate.ts#extractProvider')?.relations).toEqual(['cli:generate.ts#generateProvider']);
  });
});

/** The source of the file of an app a function is in, as the CLI reads it. */
function readApp(id: string): string {
  const file = id.slice(0, id.indexOf('#'));
  for (const framework of ['hono', 'nextjs']) {
    const found = cli.generate(framework).find((entry) => entry.source === file);
    if (found !== undefined) return found.changedBy?.[0]?.before ?? found.content;
  }
  return '';
}
