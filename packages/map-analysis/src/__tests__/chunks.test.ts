import { describe, expect, it } from 'vitest';
import type { MemberDoc } from '@maronn-openid-connect/code-graph';
import { checkChunks, chunksOf, renderChunks, type ChunksInput } from '../chunks.js';
import type { CodeFunction, GeneratedCode, GeneratedFunction } from '../generated.js';
import type { FunctionEntry, MapData } from '../model.js';

const PIPELINE = 'hono:oidc-provider/pipeline.ts#token';
const PERSIST = 'hono:oidc-provider/steps/persist.ts#persist';
const MTLS = 'hono:oidc-provider/steps/mtls.ts#authenticate';
const KV = 'hono:oidc-provider/db/kv/stores.ts#createStores';
const MEMORY = 'hono:oidc-provider/db/memory/stores.ts#createStores';
const SET = 'hono:oidc-provider/store.ts#TokenStorage.set';
const CHANGE = 'cli:generate.ts#transformPipeline';

const TEXTS: Record<string, string> = {
  'hono:oidc-provider/pipeline.ts': "import { persist } from './steps/persist.js';\nfunction token() {\n  const mutualTls = authenticate();\n  persist(mutualTls);\n}",
  'hono:oidc-provider/steps/persist.ts': 'export function persist() {\n  store.set();\n}',
  'hono:oidc-provider/steps/mtls.ts': 'export function authenticate() {}',
  'hono:oidc-provider/db/kv/stores.ts': 'export function createStores() {\n  return { set() { kv(); } };\n}',
  'hono:oidc-provider/db/memory/stores.ts': 'export function createStores() {\n  return { set() { memory(); } };\n}',
};

function entry(id: string, start: number, end: number, extra: Partial<FunctionEntry> = {}): FunctionEntry {
  const [file, name] = id.split('#') as [string, string];
  const [root, module] = [file.slice(0, file.indexOf(':')), file.slice(file.indexOf(':') + 1)];
  return { id, name, package: root, module, line: start, exported: true, kind: 'other', summary: `${name} の説明`, calls: [], calledBy: [], sites: [], frame: '', source: { file, start, end }, ...extra };
}

function member(root: string, module: string, files: readonly string[]): MemberDoc {
  const id = `${root}:${module}#TokenStorage.set`;
  return {
    id, type: 'TokenStorage', member: 'set', summary: 'トークンを保存する。', package: root, module, line: 1,
    implementations: files.map((file) => ({ id: `${file}#createStores/TokenStorage.set`, function: `${file}#createStores`, file, start: 2, end: 2 })),
  };
}

function generatedFunction(id: string, start: number, end: number, extra: Partial<GeneratedFunction> = {}): [string, GeneratedFunction] {
  const [file, name] = id.split('#') as [string, string];
  const code: CodeFunction = { id, name, root: file.slice(0, file.indexOf(':')), module: file.slice(file.indexOf(':') + 1), start, end, relations: [] };
  return [id, { ...code, changedBy: [], ...extra }];
}

const flow = { version: 2 as const, features: {}, scopes: [], db: null, edges: [] };
const step = (id: string, functionId: string) => ({ id, label: `${id} する`, kind: 'persist' as const, spec: 'RFC 7662 §2.2', function: '', functionId, calls: [], consumes: [], produces: [], removable: false });

function input(): ChunksInput {
  const generated: GeneratedCode = {
    roots: [],
    texts: new Map([
      ['generated-hono:pipeline.ts', 'function token() {\n  const mutualTls = undefined;\n  persist(mutualTls);\n}'],
      ['generated-hono:steps/persist.ts', TEXTS['hono:oidc-provider/steps/persist.ts'] as string],
      ['generated-hono:db/stores.ts', TEXTS['hono:oidc-provider/db/memory/stores.ts'] as string],
      ['generated-hono:step-values.ts', 'export function runSteps() {}'],
      ['cli:generate.ts', '/** Remove the steps. */\nexport function transformPipeline() {}'],
    ]),
    sources: new Map([
      ['generated-hono:pipeline.ts', 'hono:oidc-provider/pipeline.ts'],
      ['generated-hono:steps/persist.ts', 'hono:oidc-provider/steps/persist.ts'],
      ['generated-hono:db/stores.ts', 'hono:oidc-provider/db/memory/stores.ts'],
    ]),
    cli: new Map([[CHANGE, { id: CHANGE, name: 'transformPipeline', root: 'cli', module: 'generate.ts', start: 2, end: 2, relations: [] }]]),
    generated: new Map([
      generatedFunction('generated-hono:pipeline.ts#token', 1, 4, { source: PIPELINE, changedBy: [CHANGE], relations: ['generated-hono:steps/persist.ts#persist', 'generated-hono:store.ts#TokenStorage.set'] }),
      generatedFunction('generated-hono:steps/persist.ts#persist', 1, 3, { source: PERSIST, relations: ['generated-hono:store.ts#TokenStorage.set', 'generated-hono:step-values.ts#runSteps'] }),
      generatedFunction('generated-hono:db/stores.ts#createStores', 1, 3, { source: MEMORY }),
      generatedFunction('generated-hono:step-values.ts#runSteps', 1, 1, { changedBy: [CHANGE] }),
    ]),
    members: new Map([['generated-hono:store.ts#TokenStorage.set', member('generated-hono', 'store.ts', ['generated-hono:db/stores.ts'])]]),
  };
  const data: Pick<MapData, 'flows' | 'functions' | 'members'> = {
    flows: { hono: { ...flow, endpoints: [{ id: 'token', label: '', path: '/token', methods: ['POST'], layer: 'api', group: { id: '', label: '' }, rearrangeable: true, root: '', edges: [], steps: [step('mtls', MTLS), step('persist', PERSIST)] }] } },
    functions: Object.fromEntries(
      [
        entry(PIPELINE, 2, 5, { calls: [MTLS, PERSIST] }),
        entry(PERSIST, 1, 3, { members: [SET], calledBy: [PIPELINE], description: '二つめの段落。' }),
        entry(MTLS, 1, 1, { calledBy: [PIPELINE] }),
        entry(KV, 1, 3),
        entry(MEMORY, 1, 3),
      ].map((item) => [item.id, item]),
    ),
    members: { [SET]: member('hono', 'oidc-provider/store.ts', ['hono:oidc-provider/db/kv/stores.ts', 'hono:oidc-provider/db/memory/stores.ts']) },
  };
  return { data, texts: new Map(Object.entries(TEXTS)), generated, descriptions: { [CHANGE]: { summary: 'Remove the steps.' } } };
}

describe('chunksOf', () => {
  const chunks = chunksOf(input());
  const chunk = (id: string) => chunks.find((candidate) => candidate.id === id);

  it('should cut the code into functions and implementations, with the lines of each', () => {
    expect(chunks.map((candidate) => candidate.id)).toEqual([
      CHANGE,
      'generated-hono:pipeline.ts#token',
      'generated-hono:step-values.ts#runSteps',
      KV,
      `${KV}/TokenStorage.set`,
      MEMORY,
      `${MEMORY}/TokenStorage.set`,
      PIPELINE,
      MTLS,
      PERSIST,
    ].sort());
    expect(chunk(PIPELINE)).toMatchObject({ kind: 'function', root: 'hono', file: 'oidc-provider/pipeline.ts', start: 2, end: 5 });
    expect(chunk(`${KV}/TokenStorage.set`)).toMatchObject({ kind: 'implementation', start: 2, end: 2, code: '  return { set() { kv(); } };' });
  });

  it('should put the name, the step, the words and the code in the text to search', () => {
    expect(chunk(PERSIST)?.text).toBe('persist\n[persist] persist する — RFC 7662 §2.2\npersist の説明\n二つめの段落。\nexport function persist() {\n  store.set();\n}');
  });

  it('should name the steps a pipeline runs, and of a generated one only those it still has', () => {
    expect(chunk(PIPELINE)?.text).toContain('[mtls] mtls する');
    expect(chunk('generated-hono:pipeline.ts#token')?.text).toContain('[persist] persist する');
    expect(chunk('generated-hono:pipeline.ts#token')?.text).not.toContain('[mtls]');
  });

  it('should lead from a function to every implementation of a member it calls, and back', () => {
    expect(chunk(PERSIST)?.links).toEqual({ calls: [], implementations: [`${KV}/TokenStorage.set`, `${MEMORY}/TokenStorage.set`], calledBy: [PIPELINE] });
    expect(chunk(`${KV}/TokenStorage.set`)?.links.calledBy).toEqual([PERSIST]);
  });

  it('should lead from a generated function to its source and to the function of the CLI, and to the code of the apps it calls as it is', () => {
    expect(chunk('generated-hono:pipeline.ts#token')?.links).toEqual({
      calls: [PERSIST],
      implementations: [`${MEMORY}/TokenStorage.set`],
      calledBy: [],
      generatedFrom: [PIPELINE],
      changedBy: [CHANGE],
    });
  });

  it('should name no source for a function the CLI writes, and its callers by the code of the apps', () => {
    expect(chunk('generated-hono:step-values.ts#runSteps')?.links).toEqual({ calls: [], implementations: [], calledBy: [PERSIST], generatedFrom: [], changedBy: [CHANGE] });
  });

  it('should lead back from a generated function to the implementation that calls it, by the code of the apps', () => {
    const base = input();
    const place = (file: string, start: number, calls: string[]) => ({ id: `${file}#tokenRoute/Route.POST`, file, start, end: start, calls });
    const route = (root: string, module: string, implementation: ReturnType<typeof place>): MemberDoc => ({ id: `${root}:${module}#Route.POST`, type: 'Route', member: 'POST', summary: '', package: root, module, line: 1, implementations: [implementation] });
    const cut = chunksOf({
      ...base,
      data: { ...base.data, members: { ...base.data.members, 'hono:oidc-provider/route.ts#Route.POST': route('hono', 'oidc-provider/route.ts', place('hono:oidc-provider/pipeline.ts', 1, [PIPELINE])) } },
      generated: { ...base.generated, members: new Map([...base.generated.members, ['generated-hono:route.ts#Route.POST', route('generated-hono', 'route.ts', place('generated-hono:pipeline.ts', 1, ['generated-hono:pipeline.ts#token']))]]) },
    });
    const calledBy = (id: string) => cut.find((candidate) => candidate.id === id)?.links.calledBy;
    expect(calledBy('generated-hono:pipeline.ts#token')).toEqual(['hono:oidc-provider/pipeline.ts#tokenRoute/Route.POST']);
    expect(calledBy(PIPELINE)).toEqual(['hono:oidc-provider/pipeline.ts#tokenRoute/Route.POST']);
  });

  describe('a member of core the apps implement', () => {
    const FIND = 'core:client.ts#ClientResolver.findClient';
    const TOKEN_FIND = 'core:token.ts#TokenClientResolver.findClient';
    const AUTHORIZE = { core: 'core:client.ts#validateClient', hono: 'hono:a.ts#authorize', nextjs: 'nextjs:a.ts#authorize' };
    const PLACES = { hono: 'hono:clients.ts#createClients/ClientResolver.findClient', nextjs: 'nextjs:clients.ts#createClients/ClientResolver.findClient', generated: 'generated-hono:clients.ts#createClients/ClientResolver.findClient' };
    const memberOf = (id: string, places: readonly string[]): MemberDoc => {
      const [module, name] = id.slice('core:'.length).split('#') as [string, string];
      const [type, own] = name.split('.') as [string, string];
      const implementations = places.map((place) => ({ id: place, function: place.slice(0, place.lastIndexOf('/')), file: place.slice(0, place.indexOf('#')), start: 2, end: 2 }));
      return { id, type, member: own, summary: '', package: 'core', module, line: 1, implementations };
    };
    const base = input();
    // One function implements the resolver of the token endpoint with that of core: the place is in both members.
    const members = [memberOf(TOKEN_FIND, [PLACES.hono]), memberOf(FIND, [PLACES.hono, PLACES.nextjs])];
    const cut = chunksOf({
      ...base,
      data: {
        flows: {},
        functions: Object.fromEntries(Object.values(AUTHORIZE).map((id) => [id, entry(id, 1, 1, { members: id === AUTHORIZE.hono ? [FIND, TOKEN_FIND] : [FIND] })])),
        members: Object.fromEntries(members.map((item) => [item.id, item])),
      },
      texts: new Map([...Object.values(AUTHORIZE), PLACES.hono, PLACES.nextjs].map((id) => [id.slice(0, id.indexOf('#')), 'const clients = {\n  findClient() {},\n};'])),
      generated: { ...base.generated, sources: new Map([['generated-hono:clients.ts', 'hono:clients.ts']]), cli: new Map(), generated: new Map(), members: new Map([[FIND, memberOf(FIND, [PLACES.generated])]]), texts: new Map([['generated-hono:clients.ts', 'const clients = {\n  findClient() {},\n};']]) },
    });
    const linksOf = (id: string) => cut.find((candidate) => candidate.id === id)?.links;

    it('should lead from an app to its own implementations, and from core to those of both', () => {
      expect(linksOf(AUTHORIZE.hono)?.implementations).toEqual([PLACES.hono]);
      expect(linksOf(AUTHORIZE.nextjs)?.implementations).toEqual([PLACES.nextjs]);
      expect(linksOf(AUTHORIZE.core)?.implementations).toEqual([PLACES.hono, PLACES.nextjs]);
    });

    it('should lead back from an implementation to the callers of its own app and to those in core', () => {
      expect(linksOf(PLACES.nextjs)?.calledBy).toEqual([AUTHORIZE.core, AUTHORIZE.nextjs]);
    });

    it('should write one line of a place that implements two members', () => {
      expect(cut.filter((candidate) => candidate.id === PLACES.hono).map((candidate) => candidate.text.split('\n')[0])).toEqual(['ClientResolver.findClient']);
    });
  });

  it('should write one object a line', () => {
    expect(renderChunks(chunks).trimEnd().split('\n').map((line) => (JSON.parse(line) as { id: string }).id)).toEqual(chunks.map((candidate) => candidate.id));
  });
});

describe('checkChunks', () => {
  const chunks = chunksOf(input());

  it('should accept chunks whose links all have a line', () => {
    expect(checkChunks(chunks)).toEqual([]);
  });

  it('should report a link without a line, a line twice, and a generated function that is the one of the apps', () => {
    const [first] = chunks;
    if (first === undefined) throw new Error('no chunk');
    expect(checkChunks([...chunks.filter((chunk) => chunk.id !== MTLS), first])).toEqual([
      `chunks.jsonl has two lines of ${first.id}`,
      `${PIPELINE} links to ${MTLS} (calls), which has no line in chunks.jsonl`,
    ]);
    expect(checkChunks([{ ...first, id: 'generated-hono:a.ts#a', root: 'generated-hono' }, first])).toEqual([
      'generated-hono:a.ts#a is generated as the apps have it: chunks.jsonl holds it twice',
    ]);
  });
});
