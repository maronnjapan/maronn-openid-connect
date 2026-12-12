/**
 * The part of a vitest.config the reports and the reach add, spread into its
 * `test`: nothing at all unless MARONN_TEST_REPORTS or MARONN_REACH is set,
 * so `pnpm test` runs as it always has.
 *
 * - Reports (either variable): Vitest's JSON (vitest/<name>.json) and JUnit
 *   (junit/vitest-<name>.xml) next to the usual console reporter.
 * - Reach (MARONN_REACH=1, for a package that names the roots it reaches):
 *   the Istanbul coverage of those roots, its lcov (coverage/vitest/<name>/lcov.info),
 *   and a setup file that takes the functions each test ran from the counters,
 *   which the reporter writes as reach/vitest-<name>.jsonl. The setup file
 *   runs in the workers, where the only way back from the positions Istanbul
 *   gives (in the code Vite transformed) to the lines of the source is the
 *   input source map on each file coverage, so the run instruments with an
 *   instrumenter that keeps it (sourceMappedInstrumenter).
 * - Exchanges (with the reach, for a package that names the setup file of its
 *   recorder): that setup file after the one of the reach, and the HTTP
 *   exchanges of each test (exchanges.js), which the reporter writes as
 *   exchanges/vitest-<name>.jsonl.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInstrumenter } from '@vitest/istanbul-lib-instrument';
import { configDefaults } from 'vitest/config';
import { reachEnabled, reportsDirectory } from './env.js';

/** Files of a root that are not the code of the function catalog. */
const NOT_CATALOG = [
  '**/node_modules/**',
  '**/dist/**',
  '**/*.d.ts',
  '**/*.test.*',
  '**/*.spec.*',
  '**/test-helpers.ts',
  '**/test-support/**',
];

/**
 * The directory of a package, from the URL or path of its vitest.config (or
 * of the directory itself).
 * @param {string | URL} root
 * @returns {string}
 */
function packageDirectory(root) {
  const path = root instanceof URL || String(root).startsWith('file:') ? fileURLToPath(root) : String(root);
  return /\.[cm]?[jt]s$/.test(path) ? dirname(path) : path.replace(/\/$/, '');
}

/**
 * The root of the pnpm workspace a directory is in: the nearest directory up
 * from it with a pnpm-workspace.yaml.
 * @param {string} directory
 * @returns {string}
 */
function workspaceRoot(directory) {
  for (let current = directory; ; current = dirname(current)) {
    if (existsSync(join(current, 'pnpm-workspace.yaml'))) return current;
    if (dirname(current) === current) throw new Error(`No pnpm-workspace.yaml above ${directory}`);
  }
}

/**
 * The name of a package without its scope (@maronn-openid-connect/app-hono → app-hono).
 * @param {string} directory
 * @returns {string}
 */
function packageName(directory) {
  const { name } = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
  return String(name).replace(/^@[^/]+\//, '');
}

/**
 * The instrumenter of a measured run: Istanbul's own, with the options
 * Vitest's provider gives it, except that it keeps the input source map (from
 * the code Vite transformed back to the original source) on the coverage of
 * each file. Since Vitest 5.1.2 the provider leaves that map out of the
 * instrumented code and keeps it in the main process; the setup file and the
 * recorder read the counters in the workers and need it there, or every
 * position they write is a line of the transformed code (above the line of
 * the source by the comments and the types Vite dropped before it).
 * @param {import('vitest/node').InstrumenterOptions} options The runtime options Vitest gives a custom instrumenter.
 * @returns {import('vitest/node').CoverageInstrumenter}
 */
export function sourceMappedInstrumenter(options) {
  return createInstrumenter({
    produceSourceMap: true,
    autoWrap: false,
    esModules: true,
    compact: false,
    ignoreLines: true,
    // Vite combines the map of the instrumentation with the maps before it.
    combineSourceMaps: false,
    ...options,
    inputSourceMap: true,
  });
}

/**
 * The reporters, coverage and setup files a package's tests run with when
 * the reports or the reach are on (see the module comment); an empty object
 * otherwise.
 * @param {{ root: string | URL, name?: string, roots?: string[], exchanges?: string, env?: Record<string, string | undefined> }} options
 *   root: the URL of the vitest.config (import.meta.url) or the package
 *   directory; name: the name of the report files, by default the package
 *   name without its scope; roots: the repository paths of the function
 *   catalog roots its tests reach (none for the tools: reports only);
 *   exchanges: the setup file that installs the recorder of the package's
 *   framework, relative to the package (none: no exchanges).
 * @returns {import('./vitest.d.ts').TestReportsConfig}
 */
export function testReports({ root, name, roots = [], exchanges, env = process.env }) {
  const directory = reportsDirectory(env);
  if (directory === undefined) return {};
  const packageRoot = packageDirectory(root);
  const repository = workspaceRoot(packageRoot);
  const report = name ?? packageName(packageRoot);
  const reach = reachEnabled(env) && roots.length > 0;
  const recorder = reach && exchanges !== undefined ? resolve(packageRoot, exchanges) : undefined;
  const reporter = fileURLToPath(new URL('./vitest-reporter.js', import.meta.url));
  return {
    includeTaskLocation: true,
    reporters: [
      ...configDefaults.reporters,
      [reporter, {
        outputFile: join(directory, 'vitest', `${report}.json`),
        repositoryRoot: repository,
        ...(reach ? { reachFile: join(directory, 'reach', `vitest-${report}.jsonl`) } : {}),
        ...(recorder ? { exchangesFile: join(directory, 'exchanges', `vitest-${report}.jsonl`) } : {}),
      }],
      ['junit', { outputFile: join(directory, 'junit', `vitest-${report}.xml`) }],
    ],
    ...(reach
      ? {
          // The reach's setup file starts the list of the exchanges of each test and puts it on the meta; the
          // recorder's only installs what adds to it.
          setupFiles: [fileURLToPath(new URL('./vitest-setup.js', import.meta.url)), ...(recorder ? [recorder] : [])],
          // Vitest keeps the modules it transformed on disk between runs, under a key that names the coverage
          // provider but not its instrumenter: a measured run would read modules another run instrumented
          // without the input source map, and leave its own to that run. So it transforms its modules itself.
          fsModuleCache: false,
          coverage: {
            enabled: true,
            provider: 'istanbul',
            instrumenter: sourceMappedInstrumenter,
            // Relative to the package, `../` for the roots of the other
            // packages (apps/hono's tests run core's sources through an alias).
            include: roots.map((path) => `${relative(packageRoot, resolve(repository, path)) || '.'}/**/*.{js,jsx,ts,tsx,mjs,mts}`),
            exclude: NOT_CATALOG,
            allowExternal: true,
            reporter: [['lcovonly', { file: 'lcov.info', projectRoot: repository }]],
            reportsDirectory: join(directory, 'coverage', 'vitest', report),
            reportOnFailure: true,
          },
        }
      : {}),
  };
}
