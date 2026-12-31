/**
 * The steps of pipelines written for the test, compiled with the files their
 * imports name, as the build of the CLI and of the map reads those of apps/.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { any } from '../ast.js';
import { holdsSteps, importedSteps, readStep, stepProblems, stepRanges, stepsCalledBy, type StepRange } from '../steps.js';
import { Compiler, type Node, type SourceFile } from '../ts.js';

const step = (id: string, name: string, rest = '', produces: string[] = []) => `import { step } from '../../step.js';
export const meta = step({ id: '${id}', endpoint: 'demo', kind: 'resolve', label: 'Label of ${id}', function: '${name}', consumes: [], produces: ${JSON.stringify(produces)}${rest} });
export async function ${name}(...values: unknown[]): Promise<string | undefined> { return String(values[0]); }
`;

const STEPS: Record<string, string> = {
  'endpoints/step.ts': 'export function step<M>(meta: M): M { return meta; }\n',
  'endpoints/demo/steps/parse.ts': `${step('parse-request', 'parseRequest', ", spec: 'RFC 6749 §3.2'", ['params'])}export function helperOfParse(): void {}\n`,
  'endpoints/demo/steps/load.ts': step('load-client', 'loadClient', '', ['client']),
  'endpoints/demo/steps/deny.ts': step('deny', 'deny'),
  'endpoints/demo/steps/respond.ts': step('respond-error', 'respondError'),
  'endpoints/demo/steps/words.ts': 'export function wordsOf(): string { return ""; }\n',
  'features/par/steps/expand.ts': step('expand', 'expand', '', ['expanded']).replace("'../../step.js'", "'../../../endpoints/step.js'"),
  'features/par/endpoints/par/steps/store.ts': step('store', 'store').replace("'../../step.js'", "'../../../../../endpoints/step.js'"),
  // A step of a feature that runs the function of the endpoint above.
  'features/par/endpoints/par/steps/load.ts': "import { step } from '../../../../../endpoints/step.js';\nexport { loadClient } from '../../../../../endpoints/demo/steps/load.js';\nexport const meta = step({ id: 'load-again', endpoint: 'par', kind: 'resolve', label: 'Again', function: 'loadClient', consumes: [], produces: [] });\n",
};

const IMPORTS = [
  "import { parseRequest, helperOfParse } from './steps/parse.js';",
  "import { loadClient as load } from './steps/load.js';",
  "import { deny } from './steps/deny.js';",
  "import { respondError } from './steps/respond.js';",
  "import { wordsOf } from './steps/words.js';",
  "import { expand } from '../../features/par/steps/expand.js';",
].join('\n');

/** The pipelines: the code after the imports, whose first line is line 7. */
const PIPELINES: Record<string, string> = {
  row: `
export async function run(request: unknown) {
  const deps = {};
  try {
    const params = await parseRequest(request);
    helperOfParse(); // A comment at the end of a line is no comment above the next statement.
    if (params === undefined) return wordsOf();

    const expanded = await expand(params);

    // A comment an empty line away belongs to no step.

    // A comment right above a statement
    // goes with it.
    const client = await load(expanded, deps);

    return client;
  } catch (error) {
    return respondError(error);
  }
}`,
  nested: `
export async function run(action: string) {
  const params = await parseRequest(action);
  if (params === undefined) return params;

  if (action === 'deny') {
    helperOfParse();
    return deny(params);
  }

  const client = await load(params);
  if (client !== undefined) {
    const again = await load(client);
    return again;
  } else {
    return deny(client);
  }
}`,
  forms: `
export async function get(request: unknown) {
  const values = { ...(await parseRequest(request)), client: [await load(request)] };
  return values;
}
export async function post(request: unknown) {
  if (request === undefined) return deny(request);
  for (const item of [request]) await expand(item);
  switch (request) {
    case 1:
      await load(request);
      break;
    default:
      await deny(request);
  }
  const later = async () => { await parseRequest(request); };
  return later;
}`,
  values: `
export async function run(request: { params: string }) {
  const { params, rest: [first] } = await parseRequest(request);
  const own = params;
  const client = await load(request.params, own);
  const { again } = { again: first };
  if (client === undefined) {
    const inner = await expand(client);
    return inner;
  }
  return deny({ client, own: again });
}`,
  none: `
export function run(): string {
  helperOfParse();
  return wordsOf();
}`,
};

describe('the steps of a pipeline', () => {
  let directory = '';
  let compiler: Compiler | undefined;
  const files = new Map<string, SourceFile>();
  const fileOf = (module: string): SourceFile => {
    const file = files.get(module);
    if (file === undefined) throw new Error(`no file ${module}`);
    return file;
  };
  const read = (module: string): StepRange[] => stepRanges(fileOf(module), importedSteps(fileOf(module), module, (path) => files.get(path)));
  /** The lines of each range, as `id start-end`, those inside another in brackets after it. */
  const written = (ranges: readonly StepRange[]): string[] =>
    ranges.map((range) => `${range.feature === undefined ? '' : `${range.feature}/`}${range.id} ${range.start}-${range.end}${range.steps === undefined ? '' : ` [${written(range.steps).join(', ')}]`}`);

  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'code-graph-steps-'));
    const texts: Record<string, string> = {
      ...STEPS,
      ...Object.fromEntries(Object.entries(PIPELINES).map(([name, body]) => [`endpoints/${name}/pipeline.ts`, IMPORTS.replaceAll("'./steps/", "'../demo/steps/") + body])),
      'features/par/endpoints/par/pipeline.ts': "import { loadClient } from './steps/load.js';\nimport { store } from './steps/store.js';\nimport { parseRequest } from '../../../../endpoints/demo/steps/parse.js';\nexport async function run(request: unknown) {\n  await parseRequest(request);\n  await loadClient(request);\n  await store(request);\n}\n",
    };
    for (const [path, text] of Object.entries(texts)) {
      mkdirSync(dirname(join(directory, path)), { recursive: true });
      writeFileSync(join(directory, path), text);
    }
    const config = join(directory, 'tsconfig.json');
    compiler = new Compiler(directory, new Map([[config, JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'bundler', strict: true, noEmit: true, types: [] }, include: ['**/*.ts'] })]]));
    const project = compiler.project(config);
    for (const path of Object.keys(texts)) {
      const file = project.program.getSourceFile(join(directory, path));
      if (file !== undefined) files.set(path, file);
    }
  });

  afterAll(() => {
    compiler?.close();
    rmSync(directory, { recursive: true, force: true });
  });

  describe('readStep', () => {
    it('should read what step({...}) says of the step', () => {
      expect(readStep(fileOf('endpoints/demo/steps/parse.ts'))).toEqual({ id: 'parse-request', function: 'parseRequest', label: 'Label of parse-request', spec: 'RFC 6749 §3.2', produces: ['params'] });
    });

    it('should read nothing from a file that describes no step', () => {
      expect(readStep(fileOf('endpoints/demo/steps/words.ts'))).toBeUndefined();
    });
  });

  describe('importedSteps', () => {
    it('should name a step by the local name of its function, and leave out the other functions of its file', () => {
      const module = 'endpoints/row/pipeline.ts';

      expect([...importedSteps(fileOf(module), module, (path) => files.get(path)).entries()].map(([name, { id }]) => `${name}: ${id}`)).toEqual([
        'parseRequest: parse-request',
        'load: load-client',
        'deny: deny',
        'respondError: respond-error',
        'expand: expand',
      ]);
    });

    it('should name the feature of a step of another directory, and none for a pipeline of the feature itself', () => {
      const base = importedSteps(fileOf('endpoints/row/pipeline.ts'), 'endpoints/row/pipeline.ts', (path) => files.get(path));
      const own = importedSteps(fileOf('features/par/endpoints/par/pipeline.ts'), 'features/par/endpoints/par/pipeline.ts', (path) => files.get(path));

      expect([base.get('expand')?.feature, base.get('load')?.feature, own.get('store')?.feature]).toEqual(['par', undefined, undefined]);
    });

    it('should take the step of the file the import names when that file exports the function of another step', () => {
      const own = importedSteps(fileOf('features/par/endpoints/par/pipeline.ts'), 'features/par/endpoints/par/pipeline.ts', (path) => files.get(path));

      expect(own.get('loadClient')?.id).toBe('load-again');
    });
  });

  describe('stepRanges', () => {
    it('should start a step at the statement that calls its function, with the comments right above it, and end it before the next one', () => {
      expect(written(read('endpoints/row/pipeline.ts'))).toEqual(['parse-request 10-12', 'par/expand 14-14', 'load-client 18-22', 'respond-error 24-24']);
    });

    it('should give a step an if calls a range inside the step the if belongs to', () => {
      expect(written(read('endpoints/nested/pipeline.ts'))).toEqual([
        'parse-request 8-14 [deny 13-13]',
        'load-client 16-22 [load-client 18-19, deny 21-21]',
      ]);
    });

    it('should cut every function, and the statements without braces, of a case and of a function inside a statement', () => {
      expect(written(read('endpoints/forms/pipeline.ts'))).toEqual([
        // One statement that calls two steps is the first one's; the lint refuses it (lint-import-boundaries.mjs).
        'parse-request 8-9',
        'deny 12-12',
        'par/expand 13-13',
        'load-client 16-17',
        'deny 19-19',
        'parse-request 21-21',
      ]);
    });

    it('should find none in a pipeline that calls the function of no step', () => {
      expect(read('endpoints/none/pipeline.ts')).toEqual([]);
    });
  });

  describe('stepProblems', () => {
    const problemsOf = (module: string) => stepProblems(fileOf(module), importedSteps(fileOf(module), module, (path) => files.get(path)));

    it('should find none in a pipeline whose steps each have a statement and lines of their own', () => {
      expect([problemsOf('endpoints/row/pipeline.ts'), problemsOf('endpoints/nested/pipeline.ts'), problemsOf('endpoints/none/pipeline.ts')]).toEqual([[], [], []]);
    });

    it('should name a statement that calls two steps, and a step that has code of another statement on its lines', () => {
      expect(problemsOf('endpoints/forms/pipeline.ts')).toEqual([
        { line: 8, rule: 'statement-runs-two-steps', steps: ['parse-request', 'load-client'] },
        { line: 12, rule: 'step-shares-its-line', steps: ['deny'] },
        { line: 13, rule: 'step-shares-its-line', steps: ['expand'] },
        { line: 21, rule: 'step-shares-its-line', steps: ['parse-request'] },
      ]);
    });

    it('should name a value a step declares for the code after it and does not say it gives', () => {
      // params and client are in the produces of their steps, and only the step itself reads inner.
      expect(problemsOf('endpoints/values/pipeline.ts')).toEqual([
        { line: 8, rule: 'step-declares-unproduced', steps: ['parse-request'], value: 'first' },
        { line: 9, rule: 'step-declares-unproduced', steps: ['parse-request'], value: 'own' },
        { line: 11, rule: 'step-declares-unproduced', steps: ['load-client'], value: 'again' },
      ]);
    });

    it('should not take the name of a property for a value the code reads', () => {
      const module = 'endpoints/values/pipeline.ts';
      const steps = importedSteps(fileOf(module), module, (path) => files.get(path));
      const silent = new Map([...steps].map(([name, step]) => [name, { ...step, produces: [] }]));

      // The code after the step reads request.params, not the params the step declares.
      expect(stepProblems(fileOf(module), silent).map(({ value }) => value)).toEqual(['first', 'own', 'client', 'again']);
    });
  });

  describe('stepsCalledBy', () => {
    it('should list every step a statement calls itself, and none of a statement inside it', () => {
      const module = 'endpoints/forms/pipeline.ts';
      const steps = importedSteps(fileOf(module), module, (path) => files.get(path));
      const [get, post] = (fileOf(module).statements as readonly Node[]).slice(-2).map((declaration) => any(any(declaration)['body'] as Node)['statements'] as Node[]);

      expect([get?.[0], post?.[0]].map((statement) => stepsCalledBy(statement as Node, steps).map(({ id }) => id))).toEqual([['parse-request', 'load-client'], []]);
    });
  });
});

describe('holdsSteps', () => {
  it.each([
    ['oidc-provider/endpoints/token/pipeline.ts', true],
    ['oidc-provider/features/ciba/endpoints/ciba/page.tsx', true],
    ['app/_oidc-provider/features/ciba/endpoints/ciba/pages.ts', true],
    ['oidc-provider/endpoints/token/endpoint.ts', false],
    ['oidc-provider/pages/page.tsx', false],
  ])('should tell whether %s holds the steps of an endpoint', (module, expected) => {
    expect(holdsSteps(module)).toBe(expected);
  });
});
