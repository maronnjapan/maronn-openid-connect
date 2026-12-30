import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildOpFlow } from '../flow/build.js';
import { extractProvider, generateProvider } from '../generate.js';
import { run } from '../index.js';
import { DEFAULT_FEATURES, FEATURE_CONFIG_KEYS, type OidcFeatureConfig } from '../registry.js';
import { readStepsConfig } from '../steps/config.js';
import { cutAtSteps } from '../steps/pieces.js';
import { positionsOf, type StepPosition } from '../steps/steps.js';
import { STEP_VALUES } from '../steps/values.js';
import { rangesOf } from './step-ranges.js';

const everything = Object.fromEntries(FEATURE_CONFIG_KEYS.map((key) => [key, true])) as unknown as OidcFeatureConfig;

/** The steps of an endpoint that add values, as `<step> +<value>,<value>`. */
function addedBy(path: string, options: Partial<Parameters<typeof generateProvider>[0]> = {}): string[] {
  const { stepEndpoints } = generateProvider({ framework: 'hono', features: { ...DEFAULT_FEATURES }, ...options });
  const positions = stepEndpoints.find((endpoint) => endpoint.path === path)?.positions ?? [];
  const seen = new Set<string>();
  return positions.flatMap(({ id, values }) => {
    const names = values.map(({ name }) => name).filter((name) => !seen.has(name));
    names.forEach((name) => seen.add(name));
    return names.length === 0 ? [] : [`${id} +${names.join(',')}`];
  });
}

const namesOf = (position: StepPosition | undefined) => position?.values.map(({ name }) => name);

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

  it('should give the login method with its user, and the time only once the login is complete', () => {
    expect(addedBy('/login')).toEqual([
      'load-transaction +clientId,redirectUri,scopes,loginHint,acrValues',
      'authenticate-user +loginMethod,subject',
      'record-login-failure +remainingAttempts',
      'establish-session +authTime',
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
      stepEndpoints.map(({ id, positions }) => [id, [...new Set(positions.flatMap((position) => namesOf(position) ?? []))].sort()]).filter(([, names]) => names?.length !== 0),
    );

    expect(found).toEqual(Object.fromEntries(Object.entries(STEP_VALUES).map(([id, values]) => [id, values.map(({ name }) => name).sort()])));
  });

  it('should not offer a position after the step that answers', () => {
    const token = generateProvider({ framework: 'hono', features: { ...DEFAULT_FEATURES } }).stepEndpoints.find(({ id }) => id === 'token');

    expect(token?.positions.at(-1)?.id).toBe('build-token-response');
  });

  it.each(['hono', 'nextjs'])('should have a position after every step of every screen in %s, but those that answer', (framework) => {
    const { stepEndpoints } = generateProvider({ framework, features: everything });
    const flow = buildOpFlow({ features: everything, framework });
    const without = flow.endpoints
      .filter(({ layer }) => layer === 'browser')
      .map(({ id, steps }) => [id, steps.map((step) => step.id).filter((step) => !stepEndpoints.find((endpoint) => endpoint.id === id)?.positions.some((position) => position.id === step))]);

    expect(Object.fromEntries(without)).toEqual({
      // Two answer in another block or in the catch, and the last one shows the login screen.
      authorize: ['issue-authorization-code', 'continue-to-login', 'respond-error'],
      login: [],
      'login-google': [],
      consent: ['deny-authorization', 'build-authorization-response'],
      device: [],
      ciba: [],
      logout: [],
      'check-session': [],
    });
  });

  it('should give a step the GET and the POST of a screen run the values both have', () => {
    const login = generateProvider({ framework: 'hono', features: { ...DEFAULT_FEATURES } }).stepEndpoints.find(({ id }) => id === 'login');
    const at = (id: string) => login?.positions.find((position) => position.id === id);

    expect([at('load-transaction')?.places.length, namesOf(at('load-transaction')), namesOf(at('reject-cross-origin-post'))]).toEqual([2, ['clientId', 'redirectUri', 'scopes', 'loginHint', 'acrValues'], []]);
  });

  it.each([
    ['/login', ['reject-cross-origin-post', 'load-transaction', 'describe-login-screen']],
    ['/consent', ['reject-cross-origin-post', 'load-transaction', 'describe-consent-screen']],
  ])('should list the steps of %s in an order that holds for both its GET and its POST', (path, first) => {
    const positions = generateProvider({ framework: 'hono', features: { ...DEFAULT_FEATURES } }).stepEndpoints.find((endpoint) => endpoint.path === path)?.positions ?? [];
    const ids = positions.map(({ id }) => id);

    expect([ids.filter((id) => first.includes(id)), new Set(ids).size]).toEqual([first, ids.length]);
  });

  it('should have a position wherever a step runs, as after a failed login, which shows the screen again', () => {
    const login = generateProvider({ framework: 'hono', features: { ...DEFAULT_FEATURES } }).stepEndpoints.find(({ id }) => id === 'login');

    expect(login?.positions.find(({ id }) => id === 'describe-login-screen')?.places.map(({ step }) => step.indent)).toEqual(['  ', '      ']);
  });

  it('should not give a nested step the values of the step it is in', () => {
    const login = generateProvider({ framework: 'hono', features: { ...DEFAULT_FEATURES } }).stepEndpoints.find(({ id }) => id === 'login');
    const at = (id: string) => namesOf(login?.positions.find((position) => position.id === id)) ?? [];

    expect([at('record-login-failure').includes('subject'), at('record-login-failure').includes('remainingAttempts'), at('authenticate-user').includes('subject'), at('authenticate-user').includes('remainingAttempts')]).toEqual([false, true, true, false]);
  });

  it('should not offer a position after a step whose result is returned as it is', () => {
    const step = { id: 'load', endpoint: 'demo', kind: 'resolve', label: 'Load' } as Parameters<typeof positionsOf>[1][number];
    const positions = (body: string, code: string) => {
      const source = `async function demo() {\n${body}\n}\n`;
      return positionsOf(cutAtSteps(source, rangesOf(source, [['load', code]])), [step], []);
    };

    expect([
      positions('  return load();', 'return load').length,
      positions('  return load({\n    a: 1,\n\n    b: 2,\n  });', 'return load').length,
      positions('  const loaded = load();\n\n  return loaded;', 'const loaded')[0]?.places.map(({ step: { pieces }, at }) => pieces.slice(0, at)),
    ]).toEqual([0, 0, [['  const loaded = load();']]]);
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
        "    const afterAuthenticateClient = await runSteps(steps['/token']?.['authenticate-client'], { grantType: params.grant_type, clientId: tokenClient.clientId, clientScopes: tokenClient.scope }, results);",
        '    if (afterAuthenticateClient) return afterAuthenticateClient;',
      ].join('\n'),
    );
  });

  it.each([
    ['hono', '/login', 'load-transaction', 'endpoints/login/pipeline.ts', "return { kind: 'response', response: afterLoadTransaction };", 2],
    ['hono', '/login', 'record-login-failure', 'endpoints/login/pipeline.ts', "    if (afterRecordLoginFailure) return { kind: 'response', response: afterRecordLoginFailure };\n\n    if (failure.canRetry) {", 1],
    ['hono', '/logout', 'process-end-session-request', 'features/rp-initiated-logout/endpoints/logout/page.tsx', 'return toResponse(afterProcessEndSessionRequest);\n\n  return respond(views, outcome);', 2],
    ['nextjs', '/session/check', 'check-message-origin', '_oidc-provider/features/session-management/endpoints/check-session/pages.ts', 'return toResponse(afterCheckMessageOrigin);', 1],
  ])('should call the functions of a screen before it is shown (%s %s %s)', (framework, path, id, file, code, times) => {
    const stepsConfig = `import { defineSteps } from './step-values.js';\nexport default defineSteps({ '${path}': { '${id}': [() => undefined] } });\n`;
    const content = contentOf(extractProvider({ framework, features: everything, stepsConfig }), file);

    expect([content.split(code).length - 1, content.split('const results: StepResults = {};').length - 1]).toEqual([times, times]);
  });

  it('should keep the first comment of a page first, which names its JSX', () => {
    const stepsConfig = "import { defineSteps } from './step-values.js';\nexport default defineSteps({ '/device': { 'submit-user-code': [() => undefined] } });\n";
    const content = contentOf(extractProvider({ framework: 'hono', features: everything, stepsConfig }), 'features/device-authorization-grant/endpoints/device/page.tsx');

    expect([content.startsWith('/** @jsxImportSource hono/jsx */'), content.includes("import { toResponse } from '../../../../endpoints/handler.js';")]).toEqual([true, true]);
  });

  it('should not keep a variable alive because a value has its name', () => {
    const features = { ...DEFAULT_FEATURES, refreshToken: false };
    const files = extractProvider({ framework: 'hono', features, stepsConfig: config("'parse-request': [() => undefined]") });

    expect(contentOf(files, 'endpoints/token/pipeline.ts')).not.toMatch(/const (\{ )?grantType/);
  });
});

describe('readStepsConfig', () => {
  const condition = "process.env.MARONN_UNSET === 'on'";

  it('should count the functions without loading what the file imports', () => {
    const imports = "import * as acme from '@acme/missing';\nimport deny, { limit, type Options } from '@acme/missing/limit';\nimport '@acme/missing/register';\nconst options: Options = { max: 10 };";

    expect(readStepsConfig(config("'parse-request': [limit(options), acme.deny, deny], 'resolve-subject': []", '', imports)).paths).toEqual({
      '/token': { 'parse-request': 3, 'resolve-subject': 0 },
    });
  });

  it.each([
    ['an imported object spread into the options of a function', "'parse-request': [limit({ ...options, max: 10 })]", { 'parse-request': 1 }],
    ['a condition inside a function', `'parse-request': [() => (${condition} ? { status: 403 } : undefined)]`, { 'parse-request': 1 }],
    ['a function a condition adds to another one', `'parse-request': [limit, ...(${condition} ? [() => undefined] : [])]`, { 'parse-request': 1 }],
    ['an empty array around a comment', "'parse-request': [\n  // later: deny ]\n], /* [ */ \"resolve-subject\": [ ],", { 'parse-request': 0, 'resolve-subject': 0 }],
    ['a step in a comment and in a string', "// 'authenticate-client': [limit],\n'parse-request': [() => ({ status: 403, body: \"{ 'authenticate-client': [] }\" })]", { 'parse-request': 1 }],
    ['a URL in a regular expression', "'parse-request': [({ url }) => (/^https:\\/\\//.test(url) ? undefined : { status: 403 })],\n'resolve-subject': []", { 'parse-request': 1, 'resolve-subject': 0 }],
    ['brackets and quotes in a regular expression', "'parse-request': [({ url }) => (/[\\]`'\"}/]/.test(url) ? undefined : { status: 403 })],\n'resolve-subject': []", { 'parse-request': 1, 'resolve-subject': 0 }],
    ['a step id and methods as other options', "'parse-request': [limit({ methods: ['POST'], 'authenticate-client': 'ok', blocked: [] })]", { 'parse-request': 1 }],
    ['a function that can answer', "'parse-request': [{ run: () => ({ status: 403 }), canRespond: true }, { run: limit, canRespond: true }, limit]", { 'parse-request': 3 }],
    ['an instance with fields of its own', "'parse-request': [new (class { canRespond = true; max = 3; run() { return undefined; } })()]", { 'parse-request': 1 }],
    ['a long comment of slashes', `'parse-request': [\n${`${'/'.repeat(80)}\r\n`.repeat(40)}limit]`, { 'parse-request': 1 }],
  ])('should read %s', (_name, token, steps) => {
    expect(readStepsConfig(config(token, '', "import { limit, options } from './limit.js';"))).toEqual({ paths: { '/token': steps }, routes: [] });
  });

  it('should not mix a list the file fills with the empty steps', () => {
    const imports = 'const settings = { blocked: [] as string[] };\nsettings.blocked.push("a");';

    expect(readStepsConfig(config("'parse-request': [() => (settings.blocked.length > 0 ? { status: 403 } : undefined)], 'resolve-subject': []", 'routes: []', imports))).toEqual({
      paths: { '/token': { 'parse-request': 1, 'resolve-subject': 0 } },
      routes: [],
    });
  });

  const NEVER_CALLED = '"authenticate-client" of /token is empty while the code is generated';
  const WRITE_DIRECTLY = 'without a spread or an imported list, and test a condition inside the function';

  it.each([
    ['an array', `'authenticate-client': ${condition} ? [list] : []`, '', WRITE_DIRECTLY],
    ['an array compared with an import', "'authenticate-client': list.mode === 'strict' ? [() => undefined] : []", '', WRITE_DIRECTLY],
    ['the functions of an array', `'authenticate-client': [...(${condition} ? [list] : [])]`, '', NEVER_CALLED],
    ['an array of a table', "'authenticate-client': table.off", '', WRITE_DIRECTLY],
    ['a step', `...(${condition} ? { 'authenticate-client': [list] } : {})`, '', WRITE_DIRECTLY],
    ['the steps of an imported object', `...(list.mode === 'strict' ? list : {})`, '', WRITE_DIRECTLY],
    ['the steps of an endpoint', '', `'/userinfo': ${condition} ? { 'authenticate-client': [list] } : { 'authenticate-client': [] }`, WRITE_DIRECTLY],
    ['the routes', '', `routes: ${condition} ? [{ path: '/x', methods: ['GET'], run: list }] : []`, WRITE_DIRECTLY],
    ['imported routes', '', `routes: ${condition} ? list : undefined`, WRITE_DIRECTLY],
    ['one of the routes', '', `routes: [{ path: '/x', methods: ['GET'], run: list }, ...(${condition} ? list : [])]`, WRITE_DIRECTLY],
    ['a route of a helper function', '', `routes: [get('/x'), ...(${condition} ? [get('/y')] : [])]`, WRITE_DIRECTLY],
  ])('should refuse %s left out by a condition', (_name, token, more, message) => {
    const imports = "import { list } from './list.js';\nconst table = { strict: [list], off: [] };\nconst get = (path: string) => ({ path, methods: ['GET'], run: list });";

    expect(() => readStepsConfig(config(token, more, imports))).toThrow(message);
  });

  it.each([
    ['nothing', ''],
    ['a semicolon and a comment', '; // the end'],
    ['another statement', '\nfunction deny() {}'],
  ])('should read a file that has %s after defineSteps()', (_name, rest) => {
    expect(readStepsConfig(`import { defineSteps } from './step-values.js';\nexport default defineSteps({ '/token': {} },)${rest}`).paths).toEqual({ '/token': {} });
  });

  it('should refuse a condition after defineSteps()', () => {
    const strict = "defineSteps({ '/token': { 'parse-request': [() => undefined] } })";
    const text = `import { defineSteps } from './step-values.js';\nexport default defineSteps({ '/token': { 'parse-request': [] } }) && ${condition} ? ${strict} : defineSteps({ '/token': { 'parse-request': [] } });\n`;

    expect(() => readStepsConfig(text)).toThrow(`line 2: `);
  });

  it('should refuse a step the file assigns in a condition', () => {
    const text = `import { defineSteps } from './step-values.js';\nconst config = defineSteps({ '/token': { 'parse-request': [] } });\nif (${condition}) config['/token'] = { 'parse-request': [() => undefined] };\nexport default config;\n`;

    expect(() => readStepsConfig(text)).toThrow(WRITE_DIRECTLY);
  });

  it.each([
    ['a spread', "'parse-request': [...list]", '', 'without a spread or an imported list'],
    ['the steps of an imported object', '...list', '', 'without a spread or an imported list'],
    ['the endpoints of an imported object', '', '...list', 'without a spread or an imported list'],
    ['an imported list', "'parse-request': list", '', 'without a spread or an imported list'],
    ['something that is not a function', "'parse-request': ['deny']", '', '"parse-request" of /token must list functions'],
    ['a function that can answer without its function', "'parse-request': [{ canRespond: true }]", '', '"parse-request" of /token must list functions'],
    ['a misspelled canRespond', "'parse-request': [{ run: list, canRespnd: true }]", '', 'or { run, canRespond: true } for a function that can answer'],
    ['a spread of an imported entry', "'parse-request': [{ ...list, canRespond: true }]", '', 'what a spread of an import holds is not known here'],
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

  it.each(['/logout/approve', '/device/approve', '/ciba/approve', '/session/check/origin'])(
    'should refuse %s, a path of the provider that is no endpoint of the catalog',
    (path) => {
      expect(() => extractProvider({ framework: 'fastify', features: everything, stepsConfig: config('', `routes: [${route(path)}]`) })).toThrow(`${path} is a path of the provider`);
    },
  );
});

describe('the routes', () => {
  const stepsConfig = config('', "routes: [{ path: '/acme/status', methods: ['GET'], run: () => ({ status: 200 }) }]");

  it('should register them with the features for Hono, Express and Fastify', () => {
    const files = extractProvider({ framework: 'hono', features: { ...DEFAULT_FEATURES }, stepsConfig });

    expect(contentOf(files, 'features/enabled.ts')).toContain("  { id: 'custom-routes', routes: [customRoute_acme_status] },\n];");
  });

  it('should write a route.ts at their path for Next.js', () => {
    const files = extractProvider({ framework: 'nextjs', features: { ...DEFAULT_FEATURES }, stepsConfig });

    expect(contentOf(files, 'acme/status/route.ts')).toContain('export const { GET } = routeHandlers(customRoute_acme_status);');
  });

  const namesIn = (content: string) => [...content.matchAll(/^export const (customRoute\S+)/gm)].map((match) => match[1]);
  const routesConfig = (...paths: string[]) => config('', `routes: [${paths.map((path) => `{ path: '${path}', methods: ['GET'], run: () => ({ status: 200 }) }`).join(', ')}]`);

  it('should not let the route.ts of a removed route name another route', () => {
    const generate = (...paths: string[]) => extractProvider({ framework: 'nextjs', features: { ...DEFAULT_FEATURES }, stepsConfig: routesConfig(...paths) });
    const left = contentOf(generate('/acme/a', '/acme/b'), 'acme/a/route.ts');
    const names = namesIn(contentOf(generate('/acme/b'), '_oidc-provider/custom-routes.ts'));

    expect([names.length, names.filter((name) => left.includes(`${name} `))]).toEqual([1, []]);
  });

  it('should give paths that differ in one character different names', () => {
    const files = extractProvider({ framework: 'hono', features: { ...DEFAULT_FEATURES }, stepsConfig: routesConfig('/a/b', '/a-b', '/a_b', '/a.b', '/a~b', '/ab') });

    expect(new Set(namesIn(contentOf(files, 'custom-routes.ts'))).size).toBe(6);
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
    const framework = args.includes('nextjs') ? 'nextjs' : 'hono';
    run(['generate', framework, '-o', dir, ...args.filter((arg) => arg !== framework)]);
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

  it('should write nothing when a changed pipeline calls a function in one of the two places only', () => {
    writeFileSync(join(dir, 'steps.config.ts'), read('steps.config.ts').replace("'load-transaction': []", "'load-transaction': [() => undefined]"));
    generate('--update');
    const pipeline = read('endpoints/login/pipeline.ts');
    const call = pipeline.split('\n').find((line) => line.includes('await runSteps(')) ?? '';
    writeFileSync(join(dir, 'endpoints/login/pipeline.ts'), pipeline.replace(`${call}\n`, '  const afterLoadTransaction = undefined;\n'));
    const output = generate('--update');

    expect([output.includes("endpoints/login/pipeline.ts: steps['/login']?.['load-transaction']"), process.exitCode]).toEqual([true, 1]);
  });

  it.each([
    ['hono', 'endpoints/login/page.tsx', "if (screen.kind === 'response') return toResponse(screen.response);"],
    ['nextjs', '_oidc-provider/endpoints/login/pages.tsx', "if (outcome.kind === 'response') return toResponse(outcome.response);"],
    ['nextjs', '_oidc-provider/nextjs.ts', 'if (redirectTo !== undefined) redirect(redirectTo);'],
    ['nextjs', '_oidc-provider/pages/react-page.tsx', 'return isPageRedirect(screen) ? { status: 307, redirectTo: screen.redirectTo } : { status: 200, screen };'],
    ['nextjs', 'login/answer/route.ts', 'export const { GET } = routeHandlers(loginAnswerRoute);'],
  ])('should write nothing when a changed file of %s does not send the response of a function (%s)', (framework, path, line) => {
    generate('--force', framework);
    const stepsPath = framework === 'nextjs' ? '_oidc-provider/steps.config.ts' : 'steps.config.ts';
    writeFileSync(join(dir, path), read(path).replace(line, '// mine').replaceAll('redirectTo', 'mine'));
    const untouched = generate('--update', framework);
    writeFileSync(join(dir, stepsPath), read(stepsPath).replace("'load-transaction': []", "'load-transaction': [() => undefined]"));
    const output = generate('--update', framework);

    expect([untouched.includes(`${path}: ${line}`), output.includes(`${path}: ${line}`), process.exitCode]).toEqual([false, true, 1]);
  });

  it.each([
    ['endpoints/login/pages.tsx, with other quotes', 'endpoints/login/pages.tsx', 'load-transaction', (code: string) => code.replaceAll("=== 'response'", '=== "response"')],
    ['endpoints/login/pages.tsx, with a switch', 'endpoints/login/pages.tsx', 'load-transaction', (code: string) => code.replaceAll(/if \((\w+)\.kind === 'response'\) (return .*;)/g, "switch ($1.kind) { case 'response': $2 }")],
    ['nextjs.ts, with another condition', 'nextjs.ts', 'load-transaction', (code: string) => code.replace('if (redirectTo !== undefined) redirect', 'if (status === 307 && redirectTo) redirect')],
    ['nextjs.ts of before, when no function runs on GET', 'nextjs.ts', 'authenticate-user', (code: string) => code.replace('if (redirectTo !== undefined) redirect(redirectTo);', '').replaceAll('redirectTo', 'mine')],
  ])('should keep a changed file that sends what it has to (%s)', (_name, path, id, change) => {
    generate('--force', 'nextjs');
    const changed = change(read(`_oidc-provider/${path}`));
    const isChanged = changed !== read(`_oidc-provider/${path}`);
    writeFileSync(join(dir, `_oidc-provider/${path}`), changed);
    writeFileSync(join(dir, '_oidc-provider/steps.config.ts'), read('_oidc-provider/steps.config.ts').replace(`'${id}': []`, `'${id}': [() => undefined]`));
    generate('--update', 'nextjs');

    expect([isChanged, read(`_oidc-provider/${path}`) === changed, read('_oidc-provider/endpoints/login/pipeline.ts').includes(`['${id}']`), process.exitCode]).toEqual([true, true, true, undefined]);
  });

  it('should write nothing when a changed features/enabled.ts lacks a route, though it has one whose path goes on', () => {
    const routes = (...paths: string[]) => paths.map((path) => `{ path: '${path}', methods: ['GET'], run: () => ({ status: 200 }) }`).join(', ');
    writeFileSync(join(dir, 'steps.config.ts'), read('steps.config.ts').replace('routes: []', `routes: [${routes('/acme/status')}]`));
    generate('--update');
    writeFileSync(join(dir, 'features/enabled.ts'), `${read('features/enabled.ts')}\n// mine\n`);
    writeFileSync(join(dir, 'steps.config.ts'), read('steps.config.ts').replace('routes: [', `routes: [${routes('/acme')}, `));
    const output = generate('--update');

    expect([output.includes('features/enabled.ts: customRoute_acme\n'), read('custom-routes.ts').includes("'/acme'"), process.exitCode]).toEqual([true, false, 1]);
  });

  it('should write nothing when a condition leaves a function out', () => {
    writeFileSync(
      join(dir, 'steps.config.ts'),
      read('steps.config.ts').replace("'authenticate-client': []", "'authenticate-client': process.env.MARONN_UNSET === 'on' ? [() => ({ status: 403 })] : []"),
    );
    const before = read('step-values.ts');
    const output = generate('--update', '--disable', 'refresh-token');

    const line = read('steps.config.ts').split('\n').findIndex((text) => text.includes('MARONN_UNSET')) + 1;
    expect([output.includes(`steps.config.ts: line ${line}: write the steps`), read('step-values.ts') === before, process.exitCode]).toEqual([true, true, 1]);
  });

  it('should print the changes and write nothing with --dry-run', () => {
    place('authenticate-client');
    const before = read('step-values.ts');
    const output = generate('--update', '--dry-run', '--disable', 'refresh-token');

    expect([output.includes("Remove from '/token': 'decide-refresh-token-issuance'"), read('step-values.ts') === before]).toEqual([true, true]);
  });
});
