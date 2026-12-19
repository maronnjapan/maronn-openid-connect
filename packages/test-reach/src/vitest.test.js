import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { COVERAGE_KEY, functionStart } from './coverage.js';
import { encodeMappings } from './source-map.js';
import { reachInstrumenter, testReports } from './vitest.js';
import { repositoryRoot } from './env.js';

const CONFIG = new URL('../vitest.config.js', import.meta.url);
const PACKAGE = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');

describe('testReports', () => {
  it('should add nothing without MARONN_TEST_REPORTS and MARONN_REACH', () => {
    expect(testReports({ root: CONFIG, roots: ['apps/hono/src/oidc-provider/core'], env: {} })).toEqual({});
  });

  it('should add the JSON and JUnit reports, named after the package, without the reach', () => {
    const config = testReports({ root: CONFIG, roots: ['apps/hono/src/oidc-provider/core'], env: { MARONN_TEST_REPORTS: '/reports' } });
    expect(config.setupFiles).toBeUndefined();
    expect(config.coverage).toBeUndefined();
    expect(config.fsModuleCache).toBeUndefined();
    expect(config.includeTaskLocation).toBe(true);
    expect(/** @type {unknown[]} */ (config.reporters).slice(-2)).toEqual([
      [fileURLToPath(new URL('./vitest-reporter.js', import.meta.url)), { outputFile: '/reports/vitest/test-reach.json', repositoryRoot: repositoryRoot() }],
      ['junit', { outputFile: '/reports/junit/vitest-test-reach.xml' }],
    ]);
  });

  it('should measure the roots it names with MARONN_REACH=1, under work/test-reports by default', () => {
    const reports = `${repositoryRoot()}/work/test-reports`;
    const config = testReports({ root: PACKAGE, name: 'demo', roots: ['packages/test-reach/src', 'apps/hono/src/oidc-provider/core'], env: { MARONN_REACH: '1' } });
    expect(config.setupFiles).toEqual([fileURLToPath(new URL('./vitest-setup.js', import.meta.url))]);
    expect(/** @type {unknown[]} */ (config.reporters).at(-2)).toEqual([
      fileURLToPath(new URL('./vitest-reporter.js', import.meta.url)),
      { outputFile: `${reports}/vitest/demo.json`, repositoryRoot: repositoryRoot(), reachFile: `${reports}/reach/vitest-demo.jsonl` },
    ]);
    expect(config.fsModuleCache).toBe(false);
    expect(config.coverage).toMatchObject({
      enabled: true,
      provider: 'istanbul',
      instrumenter: reachInstrumenter,
      include: ['src/**/*.{js,jsx,ts,tsx,mjs,mts}', '../../apps/hono/src/oidc-provider/core/**/*.{js,jsx,ts,tsx,mjs,mts}'],
      allowExternal: true,
      reportsDirectory: `${reports}/coverage/vitest/demo`,
      reporter: [['lcovonly', { file: 'lcov.info', projectRoot: repositoryRoot() }]],
    });
  });

  it('should add the recorder of the exchanges after the reach setup file, and the exchanges file, with MARONN_REACH=1', () => {
    const config = testReports({ root: PACKAGE, name: 'demo', roots: ['apps/hono/src/oidc-provider/core'], exchanges: './src/support/record.ts', env: { MARONN_TEST_REPORTS: '/reports', MARONN_REACH: '1' } });
    expect(config.setupFiles).toEqual([fileURLToPath(new URL('./vitest-setup.js', import.meta.url)), `${PACKAGE}/src/support/record.ts`]);
    expect(/** @type {unknown[]} */ (config.reporters).at(-2)).toEqual([
      fileURLToPath(new URL('./vitest-reporter.js', import.meta.url)),
      { outputFile: '/reports/vitest/demo.json', repositoryRoot: repositoryRoot(), reachFile: '/reports/reach/vitest-demo.jsonl', exchangesFile: '/reports/exchanges/vitest-demo.jsonl' },
    ]);
  });

  it('should leave the recorder of the exchanges out when the reach is not measured', () => {
    const config = testReports({ root: PACKAGE, name: 'demo', roots: ['apps/hono/src/oidc-provider/core'], exchanges: './src/support/record.ts', env: { MARONN_TEST_REPORTS: '/reports' } });
    expect(config.setupFiles).toBeUndefined();
    expect(/** @type {unknown[]} */ (config.reporters).at(-2)).toEqual([
      fileURLToPath(new URL('./vitest-reporter.js', import.meta.url)),
      { outputFile: '/reports/vitest/demo.json', repositoryRoot: repositoryRoot() },
    ]);
  });

  it('should only report a tool that names no roots, even with MARONN_REACH=1', () => {
    const config = testReports({ root: CONFIG, env: { MARONN_REACH: '1', MARONN_TEST_REPORTS: '/reports' } });
    expect(config.coverage).toBeUndefined();
    expect(config.setupFiles).toBeUndefined();
  });
});

describe('reachInstrumenter', () => {
  // A pipeline.ts whose import spans lines and whose blank lines Vite's printer drops: `discovery` is declared on
  // line 7 and the arrow on line 11 of the source, but on lines 3 and 6 of the code Istanbul instruments.
  const source = [
    'import {',
    '  dependenciesOf,',
    '  type ProviderDependencies,',
    "} from './handler.js';",
    '',
    '/** Calls a step. */',
    'function discovery(deps: ProviderDependencies): string {',
    '  return dependenciesOf(deps);',
    '}',
    '',
    'export const handler = (deps: ProviderDependencies) => discovery(deps);',
  ];
  const transformed = [
    'import { dependenciesOf } from "./handler.js";',
    '/** Calls a step. */',
    'function discovery(deps) {',
    '\treturn dependenciesOf(deps);',
    '}',
    'export const handler = (deps) => discovery(deps);',
  ];
  // [generated column, source, original line, original column], lines and columns from 0.
  const mappings = encodeMappings([
    [[0, 0, 0, 0]],
    [[0, 0, 5, 0]],
    [[0, 0, 6, 0], [9, 0, 6, 9], [19, 0, 6, 19]],
    [[1, 0, 7, 2]],
    [[0, 0, 8, 0]],
    [[0, 0, 10, 0], [23, 0, 10, 23], [33, 0, 10, 56]],
  ]);
  const options = { coverageVariable: COVERAGE_KEY, coverageGlobalScope: 'globalThis', coverageGlobalScopeFunc: false, ignoreClassMethods: [] };

  it('should keep the input source map on the file coverage, so each function maps back to the line of its declaration', () => {
    const instrumenter = reachInstrumenter(options);
    instrumenter.instrumentSync(transformed.join('\n'), '/repo/src/pipeline.ts', { version: 3, sources: ['pipeline.ts'], names: [], mappings });
    /** @type {import('./coverage.js').FileCoverage} */
    const coverage = instrumenter.lastFileCoverage();
    const entries = Object.values(coverage.fnMap);
    expect(entries.map((entry) => entry.decl?.start.line)).toEqual([3, 6]);
    expect(entries.map((entry) => functionStart(coverage, entry))).toEqual([
      { file: '/repo/src/pipeline.ts', line: source.findIndex((line) => line.startsWith('function discovery')) + 1 },
      { file: '/repo/src/pipeline.ts', line: source.findIndex((line) => line.startsWith('export const handler')) + 1 },
    ]);
  });

  it('should give Vite the map of the instrumentation alone, as the provider does', () => {
    const instrumenter = reachInstrumenter(options);
    instrumenter.instrumentSync(transformed.join('\n'), '/repo/src/pipeline.ts', { version: 3, sources: ['pipeline.ts'], names: [], mappings });
    expect(instrumenter.lastSourceMap()?.sources).toEqual(['/repo/src/pipeline.ts']);
  });

  it('should put that map into the code the workers run, where the setup file reads it', () => {
    const instrumenter = reachInstrumenter(options);
    const instrumented = instrumenter.instrumentSync(transformed.join('\n'), '/repo/src/pipeline.ts', { version: 3, sources: ['pipeline.ts'], names: [], mappings });
    expect(instrumented).toContain('inputSourceMap');
    expect(instrumented).toContain(mappings);
  });

  it('should count on the global Vitest gives it', () => {
    const instrumenter = reachInstrumenter(options);
    expect(instrumenter.instrumentSync(transformed.join('\n'), '/repo/src/pipeline.ts', { version: 3, sources: ['pipeline.ts'], names: [], mappings })).toContain(COVERAGE_KEY);
  });
});
