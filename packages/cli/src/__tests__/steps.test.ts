import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildOpFlow } from '../flow/build.js';
import { extractProvider, generateProvider } from '../generate.js';
import { run } from '../index.js';
import { DEFAULT_FEATURES, FEATURE_CONFIG_KEYS, type OidcFeatureConfig } from '../registry.js';
import { readStepsConfig } from '../steps/config.js';
import { STEP_VALUES } from '../steps/values.js';

const everything = Object.fromEntries(FEATURE_CONFIG_KEYS.map((key) => [key, true])) as unknown as OidcFeatureConfig;

/** The steps of an endpoint that add values, as `<step> +<value>,<value>`. */
function addedBy(path: string, options: Partial<Parameters<typeof generateProvider>[0]> = {}): string[] {
  const { stepEndpoints } = generateProvider({ framework: 'hono', features: { ...DEFAULT_FEATURES }, ...options });
  const positions = stepEndpoints.find((endpoint) => endpoint.path === path)?.positions ?? [];
  return positions.filter(({ adds }) => adds.length > 0).map(({ id, adds }) => `${id} +${adds.map(({ name }) => name).join(',')}`);
}

function contentOf(files: ReturnType<typeof extractProvider>, path: string): string {
  return files.find((file) => file.path === path)?.content ?? '';
}

const config = (token: string, more = '', imports = '') =>
  `import { defineSteps } from './step-values.js';\n${imports}\nexport default defineSteps({ '/token': { ${token} }, ${more} });\n`;

describe('the values of each position', () => {
  it('should give a value after the step that makes it', () => {
    expect(addedBy('/token')).toEqual([
      'parse-request +grantType',
      'authenticate-client +clientId,clientScopes',
      'validate-authorization-code-grant +scopes',
      'resolve-subject +subject,authTime',
      'decide-refresh-token-issuance +issuesRefreshToken',
      'resolve-acr-amr +acr,amr',
    ]);
  });

  it('should leave out a value whose step belongs to a disabled feature', () => {
    expect(addedBy('/token', { features: { ...DEFAULT_FEATURES, refreshToken: false } }).join(' ')).not.toContain('issuesRefreshToken');
  });

  it('should follow the order of a flow document', () => {
    const order = buildOpFlow({ features: { ...DEFAULT_FEATURES } }).endpoints.find((endpoint) => endpoint.id === 'token')?.steps.map((step) => step.id) ?? [];
    const [subject, decision] = [order.indexOf('resolve-subject'), order.indexOf('decide-refresh-token-issuance')];
    [order[subject], order[decision]] = [order[decision] ?? '', order[subject] ?? ''];

    expect(addedBy('/token', { steps: { token: order } }).slice(3, 5)).toEqual([
      'decide-refresh-token-issuance +issuesRefreshToken',
      'resolve-subject +subject,authTime',
    ]);
  });

  it.each(['hono', 'nextjs'])('should find the step of every value of the ledger in %s', (framework) => {
    const { stepEndpoints } = generateProvider({ framework, features: everything });
    const found = Object.fromEntries(
      stepEndpoints.map(({ id, positions }) => [id, positions.flatMap(({ adds }) => adds.map(({ name }) => name)).sort()]).filter(([, names]) => names?.length !== 0),
    );

    expect(found).toEqual(Object.fromEntries(Object.entries(STEP_VALUES).map(([id, values]) => [id, values.map(({ name }) => name).sort()])));
  });

  it('should not offer a position after the step that answers', () => {
    const token = generateProvider({ framework: 'hono', features: { ...DEFAULT_FEATURES } }).stepEndpoints.find(({ id }) => id === 'token');

    expect(token?.positions.at(-1)?.id).toBe('build-token-response');
  });
});

describe('the calls in the pipeline', () => {
  it('should leave the pipelines without a call while steps.config.ts is empty', () => {
    const files = extractProvider({ framework: 'hono', features: { ...DEFAULT_FEATURES } });

    expect(files.filter(({ content }) => content.includes("from '../../steps.config.js'"))).toEqual([]);
  });

  it('should call the functions right after their step, with the values of the position', () => {
    const files = extractProvider({ framework: 'hono', features: { ...DEFAULT_FEATURES }, stepsConfig: config("'authenticate-client': [() => undefined]") });

    expect(contentOf(files, 'endpoints/token/pipeline.ts')).toContain(
      [
        '    // [after-authenticate-client] (custom) steps.config.ts',
        "    for (const run of steps['/token']?.['authenticate-client'] ?? []) {",
        '      const response = await run({ grantType: params.grant_type, clientId: tokenClient.clientId, clientScopes: tokenClient.scope });',
        '      if (response) return response;',
        '    }',
      ].join('\n'),
    );
  });

  it('should not keep a variable alive because a value has its name', () => {
    const features = { ...DEFAULT_FEATURES, refreshToken: false };
    const files = extractProvider({ framework: 'hono', features, stepsConfig: config("'parse-request': [() => undefined]") });

    expect(contentOf(files, 'endpoints/token/pipeline.ts')).not.toMatch(/const (\{ )?grantType/);
  });
});

describe('readStepsConfig', () => {
  it('should count the functions without loading what the file imports', () => {
    const imports = "import * as acme from '@acme/missing';\nimport deny, { limit, type Options } from '@acme/missing/limit';\nimport '@acme/missing/register';\nconst options: Options = { max: 10 };";

    expect(readStepsConfig(config("'parse-request': [limit(options), acme.deny, deny], 'resolve-subject': []", '', imports)).paths).toEqual({
      '/token': { 'parse-request': 3, 'resolve-subject': 0 },
    });
  });

  it.each([
    ['a spread', "'parse-request': [...list]", '', 'without a spread or an imported list'],
    ['an imported list', "'parse-request': list", '', 'without a spread or an imported list'],
    ['something that is not a function', "'parse-request': ['deny']", '', '"parse-request" of /token must list functions'],
    ['a path that leaves the output', '', "routes: [{ path: '/a/../../x', methods: ['GET'], run: list }]", "is not a path such as '/acme/status'"],
    ['a path of a private folder of Next.js', '', "routes: [{ path: '/_x', methods: ['GET'], run: list }]", "is not a path such as '/acme/status'"],
    ['a method the provider does not take', '', "routes: [{ path: '/x', methods: ['DELETE'], run: list }]", "must list 'GET', 'POST' or both"],
  ])('should refuse %s', (_name, token, more, message) => {
    expect(() => readStepsConfig(config(token, more, "import { list } from './list.js';"))).toThrow(message);
  });
});

describe('what a generation refuses', () => {
  const route = (path: string) => `{ path: '${path}', methods: ['GET'], run: () => ({ status: 200 }) }`;

  it.each([
    ['a step it does not have', 'hono', config("'resolve-subjects': [() => undefined]"), 'after "resolve-subjects" of /token, which this generation does not have'],
    ['a path of the provider', 'hono', config('', `routes: [${route('/login')}]`), '/login is a path of the provider'],
    ['a path only Next.js has', 'nextjs', config('', `routes: [${route('/login/submit')}]`), '/login/submit is a path of the provider'],
    ['a path listed twice', 'hono', config('', `routes: [${route('/x')}, ${route('/x')}]`), '/x is listed twice in routes'],
  ])('should refuse %s', (_name, framework, stepsConfig, message) => {
    expect(() => extractProvider({ framework, features: { ...DEFAULT_FEATURES }, stepsConfig })).toThrow(message);
  });
});

describe('the routes', () => {
  const stepsConfig = config('', "routes: [{ path: '/acme/status', methods: ['GET'], run: () => ({ status: 200 }) }]");

  it('should register them with the features for Hono, Express and Fastify', () => {
    const files = extractProvider({ framework: 'hono', features: { ...DEFAULT_FEATURES }, stepsConfig });

    expect(contentOf(files, 'features/enabled.ts')).toContain("  { id: 'custom-routes', routes: [customRoute0] },\n];");
  });

  it('should write a route.ts at their path for Next.js', () => {
    const files = extractProvider({ framework: 'nextjs', features: { ...DEFAULT_FEATURES }, stepsConfig });

    expect(contentOf(files, 'acme/status/route.ts')).toContain('export const { GET } = routeHandlers(customRoute0);');
  });
});

describe('generate --update with steps.config.ts', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'maronn-cli-steps-'));
    generate();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.exitCode = undefined;
    rmSync(dir, { recursive: true, force: true });
  });

  function generate(...args: string[]): string {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    run(['generate', 'hono', '-o', dir, ...args]);
    const output = [...log.mock.calls, ...error.mock.calls].flat().join('\n');
    vi.restoreAllMocks();
    return output;
  }

  const read = (path: string) => readFileSync(join(dir, path), 'utf8');
  const place = (id: string) => writeFileSync(join(dir, 'steps.config.ts'), read('steps.config.ts').replace(`'${id}': []`, `'${id}': [() => undefined]`));

  it('should write the steps again while the file is as generated', () => {
    generate('--update', '--disable', 'refresh-token');

    expect(read('steps.config.ts')).not.toContain('decide-refresh-token-issuance');
  });

  it('should keep the file once it is edited, and wire in what it holds', () => {
    place('authenticate-client');
    const edited = read('steps.config.ts');
    generate('--update');
    generate('--update', '--enable', 'dpop');

    expect([read('steps.config.ts'), read('endpoints/token/pipeline.ts').includes("steps['/token']?.['authenticate-client']")]).toEqual([edited, true]);
  });

  it('should not overwrite the edited file with --force either', () => {
    place('authenticate-client');
    const edited = read('steps.config.ts');
    generate('--force');

    expect(read('steps.config.ts')).toBe(edited);
  });

  it('should list the steps that were added and removed since the edit', () => {
    generate('--update', '--disable', 'refresh-token,introspection');
    place('authenticate-client');
    const added = generate('--update', '--disable', 'introspection');
    writeFileSync(join(dir, 'steps.config.ts'), read('steps.config.ts').replace("    'resolve-subject': [],\n", "    'resolve-subject': [],\n    'decide-refresh-token-issuance': [],\n"));
    const removed = generate('--update', '--disable', 'refresh-token,introspection');

    expect(added).toContain("  Add to '/token': 'decide-refresh-token-issuance': [] (after 'resolve-subject')");
    expect(removed).toContain("  Remove from '/token': 'decide-refresh-token-issuance'");
  });

  it('should write nothing when a function sits after a step the generation does not have', () => {
    place('decide-refresh-token-issuance');
    const before = read('endpoints/token/pipeline.ts');
    const output = generate('--update', '--disable', 'refresh-token');

    expect([output.includes('a function is placed after "decide-refresh-token-issuance" of /token'), read('endpoints/token/pipeline.ts') === before, process.exitCode]).toEqual([true, true, 1]);
  });

  it('should write nothing when the pipeline that must call a function was changed', () => {
    writeFileSync(join(dir, 'endpoints/token/pipeline.ts'), `${read('endpoints/token/pipeline.ts')}\n// mine\n`);
    writeFileSync(
      join(dir, 'steps.config.ts'),
      read('steps.config.ts').replace("'authenticate-client': []", "'authenticate-client': [() => undefined]").replace('routes: []', "routes: [{ path: '/x', methods: ['GET'], run: () => ({ status: 200 }) }]"),
    );
    const output = generate('--update');

    expect([output.includes("endpoints/token/pipeline.ts: steps['/token']?.['authenticate-client']"), existsSync(join(dir, 'custom-routes.ts')), process.exitCode]).toEqual([true, false, 1]);
  });

  it('should print the changes and write nothing with --dry-run', () => {
    place('authenticate-client');
    const before = read('step-values.ts');
    const output = generate('--update', '--dry-run', '--disable', 'refresh-token');

    expect([output.includes("Remove from '/token': 'decide-refresh-token-issuance'"), read('step-values.ts') === before]).toEqual([true, true]);
  });
});
