import { describe, expect, it } from 'vitest';
import { checkGenerated } from '../check.js';
import type { GeneratedCode } from '../generated.js';
import { changedPlaces, generatedMapOf, type GeneratedMapInput } from '../generated-map.js';
import type { FunctionEntry, MapData, SourceDocument } from '../model.js';

const lines = (text: string) => text.replace(/^\n/, '').split('\n');

describe('changedPlaces', () => {
  it('should put a binding set to undefined in the place of its call, apart from the steps removed around it', () => {
    const app = lines(`
async function token(request) {
  const nonce = await requireNonce(request);
  if (!nonce) return refuse();

  // The certificate of the connection.
  const mutualTls = await authenticateMtls(request);

  const { client } = await authenticate(request, mutualTls);

  const { jkt, binding } = await verifyProof(request);

  await validateBinding(client, jkt);

  // How the token is bound.
  return issue(client, binding);
}`);
    const before = app.filter((line) => !line.trim().startsWith('//'));
    const after = lines(`
async function token(request) {
  const mutualTls = undefined;

  const { client } = await authenticate(request, mutualTls);

  const binding = undefined;

  return issue(client, binding);
}`);
    expect(changedPlaces(app, before, after, 101, 41)).toEqual([
      { from: [102, 103], to: [42, 41] },
      { from: [106, 106], to: [42, 42] },
      { from: [110, 110], to: [46, 46] },
      { from: [112, 112], to: [47, 46] },
    ]);
  });

  it('should take a statement to its last line, and keep the code it was given where nothing changed', () => {
    const app = lines(`
function run() {
  const checked = check({
    a: 1,
  });

  use(checked);
}`);
    const after = lines(`
function run() {
  const checked = undefined;

  use(checked);
}`);
    expect(changedPlaces(app, app, after, 1, 1)).toEqual([{ from: [2, 4], to: [2, 2] }]);
    expect(changedPlaces(app, app, app, 1, 1)).toEqual([]);
  });

  it('should say where lines without a line in the apps come', () => {
    expect(changedPlaces(['f() {', '  a();', '}'], ['f() {', '  a();', '}'], ['f() {', '  a();', '  b();', '}'], 10, 20)).toEqual([{ from: [12, 11], to: [22, 22] }]);
  });
});

const APP = 'function token() {\n  // The connection.\n  const mutualTls = authenticate();\n  persist(mutualTls);\n}';
const GENERATED = 'function token() {\n  const mutualTls = undefined;\n  persist(mutualTls);\n}';
const PERSIST_APP = '// A note.\nexport function persist() {}\nexport interface Store {\n  set(): void;\n}';

function entry(id: string, start: number, end: number): FunctionEntry {
  const [file, name] = id.split('#') as [string, string];
  return { id, name, package: file.split(':')[0] as string, module: file.split(':')[1] as string, line: start, exported: true, kind: 'other', summary: '', calls: [], calledBy: [], sites: [], frame: '', source: { file, start, end } };
}

function input(): GeneratedMapInput {
  const place = (root: string, module: string, name: string, start: number, end: number) => ({ id: `${root}:${module}#${name}`, name, root, module, start, end, relations: [] });
  const generated: GeneratedCode = {
    roots: [{ name: 'cli', directory: 'packages/cli/src', project: 'packages/cli', exclude: [] }],
    texts: new Map([
      ['cli:generate.ts', 'export function transformPipeline() {}\nexport function renderStepValues() {}'],
      ['generated-hono:pipeline.ts', GENERATED],
      ['generated-hono:persist.ts', 'export function persist() {}\nexport interface Store {\n  set(): void;\n}'],
      ['generated-hono:step-values.ts', 'export function runSteps() {}'],
      ['generated-nextjs:_oidc-provider/pipeline.ts', GENERATED],
    ]),
    sources: new Map([
      ['generated-hono:pipeline.ts', 'hono:oidc-provider/pipeline.ts'],
      ['generated-hono:persist.ts', 'hono:oidc-provider/persist.ts'],
      ['generated-nextjs:_oidc-provider/pipeline.ts', 'nextjs:app/_oidc-provider/pipeline.ts'],
    ]),
    cli: new Map([place('cli', 'generate.ts', 'transformPipeline', 1, 1), place('cli', 'generate.ts', 'renderStepValues', 2, 2)].map((found) => [found.id, found])),
    generated: new Map(
      [
        { ...place('generated-hono', 'pipeline.ts', 'token', 1, 4), source: 'hono:oidc-provider/pipeline.ts#token', changedBy: ['cli:generate.ts#transformPipeline'], before: APP.replace('  // The connection.\n', '') },
        { ...place('generated-hono', 'persist.ts', 'persist', 1, 1), source: 'hono:oidc-provider/persist.ts#persist', changedBy: [] },
        { ...place('generated-hono', 'step-values.ts', 'runSteps', 1, 1), changedBy: ['cli:generate.ts#renderStepValues'] },
        { ...place('generated-nextjs', '_oidc-provider/pipeline.ts', 'token', 1, 4), source: 'nextjs:app/_oidc-provider/pipeline.ts#token', changedBy: ['cli:generate.ts#transformPipeline'], before: APP.replace('  // The connection.\n', '') },
      ].map((found) => [found.id, found]),
    ),
    members: new Map(),
    links: new Map([
      [
        'generated-hono:pipeline.ts',
        {
          targets: [
            { file: 'generated-hono:pipeline.ts', line: 2, column: 8, name: 'mutualTls', kind: 'variable' },
            { file: 'generated-hono:nowhere.ts', line: 1, column: 0, name: 'gone', kind: 'variable' },
            { file: 'generated-hono:persist.ts', line: 1, column: 16, name: 'persist', kind: 'function', function: 'generated-hono:persist.ts#persist' },
            { file: 'generated-hono:persist.ts', line: 3, column: 2, name: 'set', kind: 'method', member: 'generated-hono:persist.ts#Store.set' },
          ],
          refs: [2, 8, 9, 0, 3, 2, 4, 1, 3, 2, 7, 2, 3, 10, 9, 0, 3, 20, 3, 3],
        },
      ],
    ]),
  };
  const functions = ['hono:oidc-provider', 'nextjs:app/_oidc-provider'].flatMap((root) => [entry(`${root}/pipeline.ts#token`, 1, 5), entry(`${root}/persist.ts#persist`, 1, 2)]);
  return {
    cli: {
      definition: {
        sources: { hono: { directory: '', include: [], exclude: [] }, nextjs: { directory: '', include: [], exclude: [], twins: { 'app/_oidc-provider': { source: 'hono', path: 'oidc-provider' } } } },
        frameworks: { hono: { source: 'hono', root: 'oidc-provider', layout: 'hono', files: {} }, nextjs: { source: 'nextjs', root: 'app', layout: 'nextjs', files: {} } },
      },
    },
    generated,
    functions: Object.fromEntries(functions.map((found) => [found.id, found])),
    members: { 'hono:oidc-provider/persist.ts#Store.set': {} },
    texts: new Map(['hono:oidc-provider', 'nextjs:app/_oidc-provider'].flatMap((root) => [[`${root}/pipeline.ts`, APP], [`${root}/persist.ts`, PERSIST_APP]] as Array<[string, string]>)),
    descriptions: { 'cli:generate.ts#transformPipeline': { summary: 'Remove the steps.' } },
  };
}

describe('generatedMapOf', () => {
  it('should join a changed function to its source, to the function of the CLI and to the lines it changed', () => {
    const { map, files } = generatedMapOf(input());
    expect(map.functions['generated-hono:pipeline.ts#token']).toEqual({
      id: 'generated-hono:pipeline.ts#token', name: 'token', framework: 'hono', path: 'pipeline.ts', key: 'pipeline.ts#token', start: 1, end: 4,
      from: 'hono:oidc-provider/pipeline.ts#token', changedBy: ['cli:generate.ts#transformPipeline'], file: 'generated-hono:pipeline.ts', changes: [{ from: [3, 3], to: [2, 2] }],
    });
    // The same function of Next.js has the same key, wherever its provider is.
    expect(map.functions['generated-nextjs:_oidc-provider/pipeline.ts#token']).toMatchObject({ path: '_oidc-provider/pipeline.ts', key: 'pipeline.ts#token' });
    expect(map.cli['cli:generate.ts#transformPipeline']).toEqual({ id: 'cli:generate.ts#transformPipeline', name: 'transformPipeline', summary: 'Remove the steps.', source: { file: 'cli:generate.ts', start: 1, end: 1 } });
    expect(files.get('cli:generate.ts')?.path).toBe('packages/cli/src/generate.ts');
  });

  it('should open the files of the CLI and the generated files the CLI changed or wrote, and leave out those that are the code of the apps', () => {
    const { map, files } = generatedMapOf(input());
    expect([...files].map(([, file]) => file.path)).toEqual(['packages/cli/src/generate.ts', 'generated-hono/pipeline.ts', 'generated-hono/step-values.ts', 'generated-nextjs/_oidc-provider/pipeline.ts']);
    expect(map.functions['generated-hono:persist.ts#persist']).toEqual({ id: 'generated-hono:persist.ts#persist', name: 'persist', framework: 'hono', path: 'persist.ts', key: 'persist.ts#persist', start: 1, end: 1, from: 'hono:oidc-provider/persist.ts#persist' });
    expect(map.functions['generated-hono:step-values.ts#runSteps']).toMatchObject({ changedBy: ['cli:generate.ts#renderStepValues'], file: 'generated-hono:step-values.ts' });
  });

  it('should send a name declared in a generated file the page does not open to the line of the file of the apps, and drop one declared nowhere', () => {
    expect(generatedMapOf(input()).links.get('generated-hono:pipeline.ts')).toEqual({
      targets: [
        { file: 'generated-hono:pipeline.ts', line: 2, column: 8, name: 'mutualTls', kind: 'variable' },
        { file: 'hono:oidc-provider/persist.ts', line: 2, column: 16, name: 'persist', kind: 'function', function: 'hono:oidc-provider/persist.ts#persist' },
        { file: 'hono:oidc-provider/persist.ts', line: 4, column: 2, name: 'set', kind: 'method', member: 'hono:oidc-provider/persist.ts#Store.set' },
      ],
      refs: [2, 8, 9, 0, 3, 2, 7, 1, 3, 10, 9, 0, 3, 20, 3, 2],
    });
  });
});

describe('checkGenerated', () => {
  function built(): { data: Pick<MapData, 'functions' | 'generated' | 'sources'>; documents: Map<string, SourceDocument> } {
    const { map, files } = generatedMapOf(input());
    const texts = new Map([...input().texts, ...[...files].map(([id, file]) => [id, file.code] as [string, string])]);
    return { data: { functions: { ...input().functions }, generated: map, sources: {} }, documents: new Map([...texts].map(([id, code]) => [id, { code } as SourceDocument])) };
  }

  it('should accept a map that names only what it has and lists every changed place', () => {
    const { data, documents } = built();
    expect(checkGenerated(data, documents)).toEqual([]);
  });

  it('should find a place the map leaves out, and an id it does not have', () => {
    const { data, documents } = built();
    const token = data.generated.functions['generated-hono:pipeline.ts#token'];
    if (token !== undefined) token.changes = [{ from: [2, 2], to: [1, 0] }];
    delete data.generated.cli['cli:generate.ts#renderStepValues'];
    delete data.functions['hono:oidc-provider/persist.ts#persist'];
    expect(checkGenerated(data, documents)).toEqual([
      'generated-hono:persist.ts#persist is made from hono:oidc-provider/persist.ts#persist, which the map does not have',
      'generated-hono:pipeline.ts#token differs from hono:oidc-provider/pipeline.ts#token outside the places the map lists',
      'generated-hono:step-values.ts#runSteps is changed by cli:generate.ts#renderStepValues, which the map does not have',
    ]);
  });
});
