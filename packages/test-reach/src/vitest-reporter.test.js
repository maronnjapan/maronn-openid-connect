import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import TestReportsReporter, { misplacedFunctions, rawExchangesOf, rawReachOf, reachOutOfStep } from './vitest-reporter.js';

/** @type {string[]} */
const directories = [];

/**
 * A test case the way the reporter reads it from Vitest.
 * @param {{ state: string, retryCount?: number, meta?: Record<string, unknown> }} result
 * @returns {any}
 */
function testCase({ state, retryCount = 0, meta = {} }) {
  const module = { type: 'module', moduleId: '/repo/apps/hono/src/oidc-provider/endpoints/token/steps/authenticate-client.test.ts' };
  const outer = { type: 'suite', name: 'authenticateTokenClient', parent: module };
  const inner = { type: 'suite', name: 'Authenticated clients', parent: outer };
  return {
    module,
    parent: inner,
    name: 'should authenticate a client_secret_basic client',
    result: () => ({ state }),
    diagnostic: () => ({ retryCount }),
    meta: () => meta,
  };
}

/**
 * An exchange as the recorder puts it on the meta: what ran by absolute path,
 * in the catalog, in a helper of the tests, in a dependency and outside the
 * repository.
 * @returns {import('./exchanges.js').Exchange}
 */
function tokenExchange() {
  return {
    request: {
      method: 'POST',
      url: 'https://op.example.com/token',
      headers: [['content-type', 'application/x-www-form-urlencoded']],
      body: 'grant_type=refresh_token&refresh_token=rt-1',
    },
    response: { status: 200, headers: [['content-type', 'application/json']], body: '{"access_token":"at"}' },
    ran: {
      '/repo/apps/hono/src/oidc-provider/core/token-request.ts': { s: [[30, 2, 1]], b: [], f: [[29, 'parseTokenRequest']] },
      '/repo/apps/hono/src/oidc-provider/endpoints/token/pipeline.ts': { s: [[51, 4, 1]], b: [[81, 6, 'binary-expr', [1, 0]]], f: [[41]] },
      '/repo/apps/hono/src/test-support/token.ts': { s: [[1, 0, 1]], b: [], f: [] },
      '/repo/node_modules/hono/dist/hono-base.js': { s: [[1, 0, 1]], b: [], f: [] },
      '/elsewhere/a.ts': { s: [[1, 0, 1]], b: [], f: [] },
    },
  };
}

/**
 * A new directory for the files a reporter writes, removed after the test.
 * @returns {string}
 */
function reportsDirectory() {
  const directory = mkdtempSync(join(tmpdir(), 'test-reach-reporter-'));
  directories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

describe('rawReachOf', () => {
  it('should name the test by its repository file, describe path and title, and keep the functions of the catalog', () => {
    const reached = [
      { file: '/repo/apps/hono/src/oidc-provider/core/client-auth.ts', line: 154, name: 'extractClientCredentials' },
      { file: '/repo/apps/hono/src/oidc-provider/endpoints/token/steps/authenticate-client.ts', line: 35, name: 'authenticateTokenClient' },
      { file: '/repo/apps/hono/src/test-support/token.ts', line: 10 },
      { file: '/repo/node_modules/hono/dist/index.js', line: 1 },
      { file: '/elsewhere/a.ts', line: 1 },
    ];
    expect(rawReachOf(testCase({ state: 'passed' }), reached, '/repo')).toEqual({
      file: 'apps/hono/src/oidc-provider/endpoints/token/steps/authenticate-client.test.ts',
      path: ['authenticateTokenClient', 'Authenticated clients'],
      title: 'should authenticate a client_secret_basic client',
      functions: [
        { file: 'apps/hono/src/oidc-provider/core/client-auth.ts', line: 154, name: 'extractClientCredentials' },
        { file: 'apps/hono/src/oidc-provider/endpoints/token/steps/authenticate-client.ts', line: 35, name: 'authenticateTokenClient' },
      ],
      status: 'passed',
    });
  });

  it('should carry the retries and the status of a failed test', () => {
    expect(rawReachOf(testCase({ state: 'failed', retryCount: 2 }), [], '/repo')).toMatchObject({ retry: 2, status: 'failed', functions: [] });
  });
});

describe('rawExchangesOf', () => {
  it('should name the test as the reach does and keep what ran in the sources of the catalog, by repository path', () => {
    const line = rawExchangesOf(testCase({ state: 'passed' }), [tokenExchange()], '/repo');

    expect(line).toEqual({
      file: 'apps/hono/src/oidc-provider/endpoints/token/steps/authenticate-client.test.ts',
      path: ['authenticateTokenClient', 'Authenticated clients'],
      title: 'should authenticate a client_secret_basic client',
      exchanges: [{
        request: tokenExchange().request,
        response: tokenExchange().response,
        ran: {
          'apps/hono/src/oidc-provider/core/token-request.ts': { s: [[30, 2, 1]], b: [], f: [[29, 'parseTokenRequest']] },
          'apps/hono/src/oidc-provider/endpoints/token/pipeline.ts': { s: [[51, 4, 1]], b: [[81, 6, 'binary-expr', [1, 0]]], f: [[41]] },
        },
      }],
    });
    expect(Object.keys(/** @type {any} */ (line).exchanges[0].ran)).toEqual(['apps/hono/src/oidc-provider/core/token-request.ts', 'apps/hono/src/oidc-provider/endpoints/token/pipeline.ts']);
  });

  it('should keep where an exchange was sent from to the files of the repository, by repository path', () => {
    const exchange = { request: { method: 'GET', url: 'https://op.example.com/jwks', headers: [] }, from: /** @type {Array<[string, number]>} */ ([['/repo/apps/hono/src/support.ts', 4], ['/elsewhere/other.ts', 9], ['/repo/apps/hono/src/jwks.test.ts', 21]]), ran: {} };
    const unknown = { request: { method: 'GET', url: 'https://op.example.com/jwks', headers: [] }, from: /** @type {Array<[string, number]>} */ ([['/elsewhere/other.ts', 9]]), ran: {} };

    const line = /** @type {any} */ (rawExchangesOf(testCase({ state: 'passed' }), [exchange, unknown], '/repo'));

    expect(line.exchanges.map((/** @type {{ from?: unknown }} */ item) => item.from)).toEqual([[['apps/hono/src/support.ts', 4], ['apps/hono/src/jwks.test.ts', 21]], undefined]);
  });

  it('should keep the overlap and the error of an exchange', () => {
    const exchange = { request: { method: 'GET', url: 'https://op.example.com/jwks', headers: [] }, overlapped: /** @type {const} */ (true), error: 'TypeError: boom', ran: {} };

    expect(rawExchangesOf(testCase({ state: 'failed' }), [exchange], '/repo')).toMatchObject({ exchanges: [exchange] });
  });
});

describe('misplacedFunctions', () => {
  const SOURCE = ['/** Greets. */', 'export function greet(name: string): string {', '  return `hello ${name}`;', '}', 'const $id = function $id() {};'];
  /**
   * The lines of the one source these tests read.
   * @param {string} path
   * @returns {string[] | undefined}
   */
  const linesOf = (path) => (path === 'apps/hono/src/oidc-provider/core/greet.ts' ? SOURCE : undefined);

  it('should find nothing when each named function is at the line of its name', () => {
    const functions = [
      { file: 'apps/hono/src/oidc-provider/core/greet.ts', line: 2, name: 'greet' },
      { file: 'apps/hono/src/oidc-provider/core/greet.ts', line: 5, name: '$id' },
    ];
    expect(misplacedFunctions(functions, linesOf)).toEqual([]);
  });

  it('should find a named function whose line does not have its name', () => {
    const functions = [{ file: 'apps/hono/src/oidc-provider/core/greet.ts', line: 1, name: 'greet' }];
    expect(misplacedFunctions(functions, linesOf)).toEqual([{ file: 'apps/hono/src/oidc-provider/core/greet.ts', line: 1, name: 'greet' }]);
  });

  it('should not take a longer name on the line for the name', () => {
    const functions = [{ file: 'apps/hono/src/oidc-provider/core/greet.ts', line: 2, name: 'gree' }];
    expect(misplacedFunctions(functions, linesOf)).toEqual([{ file: 'apps/hono/src/oidc-provider/core/greet.ts', line: 2, name: 'gree' }]);
  });

  it('should leave a function without a name alone', () => {
    expect(misplacedFunctions([{ file: 'apps/hono/src/oidc-provider/core/greet.ts', line: 1 }], linesOf)).toEqual([]);
  });

  it('should find a named function of a source that cannot be read, and one past its last line', () => {
    const functions = [
      { file: 'apps/hono/src/oidc-provider/core/gone.ts', line: 2, name: 'greet' },
      { file: 'apps/hono/src/oidc-provider/core/greet.ts', line: 99, name: 'greet' },
    ];
    expect(misplacedFunctions(functions, linesOf)).toEqual(functions);
  });
});

describe('reachOutOfStep', () => {
  it('should give no error when nothing is misplaced', () => {
    expect(reachOutOfStep([])).toBeUndefined();
  });

  it('should say how many functions are misplaced and name the first of them', () => {
    const misplaced = Array.from({ length: 7 }, (_, index) => ({ file: 'apps/hono/src/oidc-provider/core/greet.ts', line: index + 1, name: `f${index}` }));
    const message = reachOutOfStep(misplaced)?.message ?? '';
    expect(message).toContain('7 function(s)');
    expect(message).toContain('f0 is not at apps/hono/src/oidc-provider/core/greet.ts:1');
    expect(message).toContain('f4 is not at apps/hono/src/oidc-provider/core/greet.ts:5');
    expect(message).not.toContain('f5 is not at');
  });
});

describe('TestReportsReporter', () => {
  it('should write a reach line for each test and an exchanges line for each test that sent a request', () => {
    const directory = reportsDirectory();
    const reachFile = join(directory, 'reach', 'vitest-app-hono.jsonl');
    const exchangesFile = join(directory, 'exchanges', 'vitest-app-hono.jsonl');
    const reporter = new TestReportsReporter({ outputFile: join(directory, 'vitest', 'app-hono.json'), repositoryRoot: '/repo', reachFile, exchangesFile });
    reporter.onInit(/** @type {any} */ ({ config: { root: directory }, logger: { log() {} } }));

    reporter.onTestCaseResult(testCase({ state: 'passed', meta: { reach: [], exchanges: [tokenExchange()] } }));
    reporter.onTestCaseResult(testCase({ state: 'passed', meta: { reach: [] } }));
    reporter.onTestCaseResult(testCase({ state: 'passed', meta: { reach: [], exchanges: [] } }));

    const reach = readFileSync(reachFile, 'utf8').trim().split('\n');
    const exchanges = readFileSync(exchangesFile, 'utf8').trim().split('\n').map((text) => JSON.parse(text));
    expect(reach).toHaveLength(3);
    expect(exchanges).toHaveLength(1);
    expect(exchanges[0]).toEqual(rawExchangesOf(testCase({ state: 'passed' }), [tokenExchange()], '/repo'));
  });

  it('should write no exchanges file when the package records none', () => {
    const directory = reportsDirectory();
    const reachFile = join(directory, 'reach', 'vitest-core.jsonl');
    const reporter = new TestReportsReporter({ outputFile: join(directory, 'vitest', 'core.json'), repositoryRoot: '/repo', reachFile });
    reporter.onInit(/** @type {any} */ ({ config: { root: directory }, logger: { log() {} } }));

    reporter.onTestCaseResult(testCase({ state: 'passed', meta: { reach: [], exchanges: [tokenExchange()] } }));

    expect(readFileSync(reachFile, 'utf8').trim().split('\n')).toHaveLength(1);
  });

  /**
   * A reporter over a repository of one source, `greet` on line 3 of apps/hono/src/oidc-provider/core/greet.ts.
   * @returns {TestReportsReporter}
   */
  function reporterOverGreet() {
    const directory = reportsDirectory();
    mkdirSync(join(directory, 'repo', 'apps', 'hono', 'src', 'oidc-provider', 'core'), { recursive: true });
    writeFileSync(join(directory, 'repo', 'apps', 'hono', 'src', 'oidc-provider', 'core', 'greet.ts'), '/** Greets. */\n\nexport function greet(): string {\n  return "hello";\n}\n');
    const reporter = new TestReportsReporter({
      outputFile: join(directory, 'vitest', 'core.json'),
      repositoryRoot: join(directory, 'repo'),
      reachFile: join(directory, 'reach', 'vitest-core.jsonl'),
    });
    // What Vitest's JSON reporter reads from Vitest when it writes its report at the end of a run.
    reporter.onInit(/** @type {any} */ ({ config: { root: directory }, logger: { log() {} }, snapshot: { summary: {} } }));
    return reporter;
  }

  it('should end the run without an error when the reach is at the lines of the sources', async () => {
    const reporter = reporterOverGreet();
    const greet = { file: join(reporter.reports.repositoryRoot, 'apps/hono/src/oidc-provider/core/greet.ts'), line: 3, name: 'greet' };

    reporter.onTestCaseResult(testCase({ state: 'passed', meta: { reach: [greet] } }));

    await expect(reporter.onTestRunEnd([])).resolves.toBeUndefined();
  });

  it('should fail the run at its end when a function of the reach is not at its line of the source', async () => {
    const reporter = reporterOverGreet();
    const greet = { file: join(reporter.reports.repositoryRoot, 'apps/hono/src/oidc-provider/core/greet.ts'), line: 1, name: 'greet' };

    reporter.onTestCaseResult(testCase({ state: 'passed', meta: { reach: [greet] } }));
    reporter.onTestCaseResult(testCase({ state: 'passed', meta: { reach: [greet] } }));

    await expect(reporter.onTestRunEnd([])).rejects.toThrow(/1 function\(s\) are not at the line the measurement gives\.\n {2}greet is not at apps\/hono\/src\/oidc-provider\/core\/greet\.ts:1\n/);
  });
});
