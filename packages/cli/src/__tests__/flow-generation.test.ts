import { describe, it, expect } from 'vitest';
import { DEFAULT_FEATURES } from '../registry.js';
import { generate } from '../generator.js';
import { buildOpFlow } from '../flow/build.js';
import { extractProvider, withoutStepsOf } from '../generate.js';
import type { ExtractionDefinition } from '../extract/templates.js';
import { rangesOf } from './step-ranges.js';

/**
 * A tiny app in the layout of apps/hono, to see what the generator does with
 * a pipeline: one endpoint with three base steps and one step of the par
 * feature between them.
 */
const DEFINITION: ExtractionDefinition = {
  sources: { app: { directory: 'unused', include: ['provider'], exclude: [] } },
  frameworks: {
    hono: { source: 'app', root: 'provider', layout: 'hono', files: {} },
  },
};

function stepFile(id: string, consumes: string[], produces: string[], extra = ''): string {
  const list = (names: string[]) => names.map((name) => `'${name}'`).join(', ');
  return `export const meta = step({ id: '${id}', endpoint: 'demo', kind: 'resolve', label: '${id}', function: '${id}', consumes: [${list(consumes)}], produces: [${list(produces)}], removable: true${extra} });\n`;
}

const PIPELINE = [
  "import { expand } from '../../features/par/steps/expand.js';",
  "import { first } from './steps/first.js';",
  "import { second } from './steps/second.js';",
  "import { third } from './steps/third.js';",
  '',
  'export async function run(c: unknown) {',
  '  const value = first(c);',
  '',
  '  const expanded = expand(value);',
  '',
  '  const other = second(value, expanded);',
  '',
  '  return third(other);',
  '}',
  '',
].join('\n');

const ENDPOINT = [
  'export const endpoint = defineEndpoint({',
  "  id: 'demo',",
  '  order: 10,',
  "  label: 'Demo',",
  "  path: '/demo',",
  "  methods: ['GET'],",
  "  layer: 'api',",
  "  group: { id: 'demo', label: 'Demo' },",
  '  rearrangeable: true,',
  '  steps: [',
  "    'first',",
  "    'expand',",
  "    'second',",
  "    'third',",
  '  ],',
  '  edges: {',
  '    chain: true,',
  '    extra: [',
  "      { from: 'expand', to: 'third', label: 'expanded', kind: 'branch' },",
  "      { from: 'first', to: 'third', label: 'short', kind: 'branch' },",
  '    ],',
  '  },',
  '});',
  '',
].join('\n');

const SOURCE = new Map<string, string>([
  ['provider/endpoints/demo/pipeline.ts', PIPELINE],
  ['provider/endpoints/demo/endpoint.ts', ENDPOINT],
  ['provider/endpoints/demo/steps/first.ts', stepFile('first', [], ['value'])],
  ['provider/endpoints/demo/steps/second.ts', stepFile('second', ['value', 'expanded'], ['other'], ", optional: ['expanded']")],
  ['provider/endpoints/demo/steps/third.ts', stepFile('third', ['other'], [])],
  ['provider/features/par/steps/expand.ts', stepFile('expand', ['value'], ['expanded'], ", feature: 'par'")],
  ['provider/features/enabled.ts', "import { par } from './par/feature.js';\n\nexport const features = [\n  par,\n];\n"],
  ['provider/features/par/feature.ts', 'export const par = {};\n'],
  ['provider/scopes.ts', 'export const CUSTOM_SCOPES: readonly string[] = [];\n'],
  ['provider/db/index.ts', "export * from './memory/index.js';\n"],
  ['provider/db/memory/index.ts', 'export const kind = 1;\n'],
]);

const STEP_RANGES = new Map([
  ['provider/endpoints/demo/pipeline.ts', rangesOf(PIPELINE, [['first', 'const value'], ['expand', 'const expanded', 'par'], ['second', 'const other'], ['third', 'return third']])],
]);

function generateDemo(options: { par: boolean; scopes?: string[]; steps?: Record<string, string[]> }) {
  const files = extractProvider({
    framework: 'hono',
    features: { ...DEFAULT_FEATURES, par: options.par },
    scopes: options.scopes ?? [],
    ...(options.steps === undefined ? {} : { steps: options.steps }),
    definition: DEFINITION,
    sourceFiles: SOURCE,
    stepRanges: STEP_RANGES,
  });
  return new Map(files.map((file) => [file.path, file.content]));
}

describe('extractProvider', () => {
  describe('features', () => {
    it('should keep the step of an enabled feature', () => {
      expect(generateDemo({ par: true }).get('endpoints/demo/pipeline.ts')).toBe(PIPELINE);
    });

    it('should remove the step and the import of a disabled feature and leave its value undefined', () => {
      expect(generateDemo({ par: false }).get('endpoints/demo/pipeline.ts')).toBe(
        [
          "import { first } from './steps/first.js';",
          "import { second } from './steps/second.js';",
          "import { third } from './steps/third.js';",
          '',
          'export async function run(c: unknown) {',
          '  const value = first(c);',
          '',
          '  const expanded = undefined;',
          '',
          '  const other = second(value, expanded);',
          '',
          '  return third(other);',
          '}',
          '',
        ].join('\n'),
      );
    });

    it('should leave the steps of a disabled feature and their edges out of endpoint.ts', () => {
      expect(generateDemo({ par: false }).get('endpoints/demo/endpoint.ts')).toBe(
        [
          'export const endpoint = defineEndpoint({',
          "  id: 'demo',",
          '  order: 10,',
          "  label: 'Demo',",
          "  path: '/demo',",
          "  methods: ['GET'],",
          "  layer: 'api',",
          "  group: { id: 'demo', label: 'Demo' },",
          '  rearrangeable: true,',
          '  steps: [',
          "    'first',",
          "    'second',",
          "    'third',",
          '  ],',
          '  edges: {',
          '    chain: true,',
          '    extra: [',
          "      { from: 'first', to: 'third', label: 'short', kind: 'branch' },",
          '    ],',
          '  },',
          '});',
          '',
        ].join('\n'),
      );
    });

    it('should keep endpoint.ts as it is when every feature of its steps is enabled', () => {
      expect(generateDemo({ par: true }).get('endpoints/demo/endpoint.ts')).toBe(ENDPOINT);
    });

    it('should leave out the directory of a disabled feature', () => {
      const paths = [...generateDemo({ par: false }).keys()];
      expect(paths.filter((path) => path.startsWith('features/par/'))).toEqual([]);
    });

    it('should list only the enabled features in features/enabled.ts', () => {
      expect(generateDemo({ par: false }).get('features/enabled.ts')).toBe('\nexport const features = [\n];\n');
    });
  });

  describe('custom scopes', () => {
    it('should write the --scope values into CUSTOM_SCOPES', () => {
      expect(generateDemo({ par: true, scopes: ['reports.read', 'reports.write'] }).get('scopes.ts')).toBe(
        "export const CUSTOM_SCOPES: readonly string[] = ['reports.read', 'reports.write'];\n",
      );
    });
  });

  describe('db', () => {
    it('should move the files of the db kind into db/ in place of db/index.ts', () => {
      const generated = generateDemo({ par: true });
      expect([...generated.keys()].filter((path) => path.startsWith('db/'))).toEqual(['db/index.ts']);
      expect(generated.get('db/index.ts')).toBe('export const kind = 1;\n');
    });
  });

  describe('flow steps', () => {
    it('should put the steps in the order of the flow document', () => {
      const pipeline = generateDemo({ par: true, steps: { demo: ['first', 'second', 'expand', 'third'] } }).get(
        'endpoints/demo/pipeline.ts',
      );
      expect(pipeline?.split('\n').slice(5)).toEqual([
        'export async function run(c: unknown) {',
        '  const value = first(c);',
        '',
        '  const other = second(value, expanded);',
        '',
        '  const expanded = expand(value);',
        '',
        '  return third(other);',
        '}',
        '',
      ]);
    });

    it('should remove a step the flow document leaves out, with its import and its step file', () => {
      const generated = generateDemo({ par: true, steps: { demo: ['first', 'second', 'third'] } });
      const pipeline = generated.get('endpoints/demo/pipeline.ts') ?? '';
      expect(pipeline.includes('expand(')).toBe(false);
      expect(pipeline.includes("from '../../features/par/steps/expand.js'")).toBe(false);
      expect(generated.has('features/par/steps/expand.ts')).toBe(false);
    });

    it('should leave a step the flow document leaves out, and its edges, out of endpoint.ts', () => {
      const endpoint = generateDemo({ par: true, steps: { demo: ['first', 'second', 'third'] } }).get(
        'endpoints/demo/endpoint.ts',
      );
      expect(endpoint?.split('\n').slice(9, 18)).toEqual([
        '  steps: [',
        "    'first',",
        "    'second',",
        "    'third',",
        '  ],',
        '  edges: {',
        '    chain: true,',
        '    extra: [',
        "      { from: 'first', to: 'third', label: 'short', kind: 'branch' },",
      ]);
    });

    it('should list the steps of endpoint.ts in the order of the flow document', () => {
      const endpoint = generateDemo({ par: true, steps: { demo: ['first', 'second', 'expand', 'third'] } }).get(
        'endpoints/demo/endpoint.ts',
      );
      expect(endpoint?.split('\n').slice(9, 15)).toEqual([
        '  steps: [',
        "    'first',",
        "    'second',",
        "    'expand',",
        "    'third',",
        '  ],',
      ]);
    });
  });
});

/** An endpoint.ts in the layout of the apps, with a fork, a fromKind rule and a journey. */
const FORKED_ENDPOINT = [
  'export const endpoint = defineEndpoint({',
  "  id: 'demo',",
  '  steps: [',
  "    'first',",
  "    'choose',",
  "    'plain',",
  "    'extended',",
  "    'respond',",
  '  ],',
  "  errorStep: 'respond',",
  '  edges: {',
  '    chain: true,',
  '    forks: [',
  "      { at: 'choose', branches: [",
  "        { step: 'plain', label: 'plain' },",
  "        { step: 'extended', label: 'extended' },",
  '      ] },',
  '    ],',
  '    fromKind: [',
  "      { kind: 'dispatch', to: 'respond', label: 'answered' },",
  '    ],',
  '  },',
  '  journeys: [',
  "    { from: 'extended', to: 'demo', label: 'again', kind: 'flow', order: 10 },",
  '  ],',
  '});',
  '',
].join('\n');

describe('withoutStepsOf', () => {
  it('should remove the branch of a fork that goes to a removed step', () => {
    expect(withoutStepsOf(FORKED_ENDPOINT, new Set(['extended'])).split('\n').slice(2, 18)).toEqual([
      '  steps: [',
      "    'first',",
      "    'choose',",
      "    'plain',",
      "    'respond',",
      '  ],',
      "  errorStep: 'respond',",
      '  edges: {',
      '    chain: true,',
      '    forks: [',
      "      { at: 'choose', branches: [",
      "        { step: 'plain', label: 'plain' },",
      '      ] },',
      '    ],',
      '    fromKind: [',
      "      { kind: 'dispatch', to: 'respond', label: 'answered' },",
    ]);
  });

  // The journeys name endpoints, not steps: an endpoint may share its id with a step.
  it('should keep the journeys', () => {
    expect(withoutStepsOf(FORKED_ENDPOINT, new Set(['extended'])).split('\n').slice(20, 23)).toEqual([
      '  journeys: [',
      "    { from: 'extended', to: 'demo', label: 'again', kind: 'flow', order: 10 },",
      '  ],',
    ]);
  });

  it('should take a removed step out of the steps the chain leaves aside, and leave no empty list', () => {
    const source = (off: string) => `export const endpoint = defineEndpoint({\n  id: 'demo',\n  steps: [\n    'first',\n    'issue',\n    'extended',\n  ],\n  edges: {\n    chain: true,${off}\n  },\n});\n`;
    const kept = (off: string) => source(off).replace("    'extended',\n", '');
    expect(withoutStepsOf(source("\n    off: ['issue', 'extended'],"), new Set(['extended']))).toBe(kept("\n    off: ['issue'],"));
    expect(withoutStepsOf(source("\n    off: ['extended'],"), new Set(['extended']))).toBe(kept(''));
  });

  it('should return the source as it is when no step is removed', () => {
    expect(withoutStepsOf(FORKED_ENDPOINT, new Set())).toBe(FORKED_ENDPOINT);
  });

  it('should refuse to remove the step a fork is at', () => {
    expect(() => withoutStepsOf(FORKED_ENDPOINT, new Set(['choose']))).toThrow(
      'endpoint.ts forks at step "choose" of a disabled feature; move the fork to a step of the base',
    );
  });

  it('should refuse to remove the error step', () => {
    expect(() => withoutStepsOf(FORKED_ENDPOINT, new Set(['respond']))).toThrow(
      'endpoint.ts still names step "respond" after removing it: write steps, edges and errorStep one entry per line',
    );
  });

  it('should refuse a steps list it cannot remove a step from line by line', () => {
    expect(() =>
      withoutStepsOf("export const endpoint = defineEndpoint({ id: 'demo', steps: ['first', 'extended'], edges: { chain: true } });\n", new Set(['extended'])),
    ).toThrow(
      'endpoint.ts still names step "extended" after removing it: write steps, edges and errorStep one entry per line',
    );
  });
});

describe('generate', () => {
  it('should leave a step a flow document left out of the pipeline of the Next.js output', () => {
    const token = buildOpFlow({ features: DEFAULT_FEATURES }).endpoints.find((endpoint) => endpoint.id === 'token');
    const kept = (token?.steps ?? []).map((step) => step.id).filter((id) => id !== 'resolve-acr-amr');
    const { files } = generate({ framework: 'nextjs', outputDir: 'out', features: DEFAULT_FEATURES, steps: { token: kept } });
    const pipeline = files.find((file) => file.path === '_oidc-provider/endpoints/token/pipeline.ts')?.content ?? '';

    expect(pipeline).toContain('resolveTokenSubject(');
    expect(pipeline).not.toContain('resolveTokenAcrAmr(');
    expect(files.map((file) => file.path)).not.toContain('_oidc-provider/endpoints/token/steps/resolve-acr-amr.ts');
  });
});
