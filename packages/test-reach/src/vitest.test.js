import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { sourceMappedInstrumenter, testReports } from './vitest.js';
import { repositoryRoot } from './env.js';

const CONFIG = new URL('../vitest.config.js', import.meta.url);
const PACKAGE = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');

describe('testReports', () => {
  it('should add nothing without MARONN_TEST_REPORTS and MARONN_REACH', () => {
    expect(testReports({ root: CONFIG, roots: ['packages/core/src'], env: {} })).toEqual({});
  });

  it('should add the JSON and JUnit reports, named after the package, without the reach', () => {
    const config = testReports({ root: CONFIG, roots: ['packages/core/src'], env: { MARONN_TEST_REPORTS: '/reports' } });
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
    const config = testReports({ root: PACKAGE, name: 'demo', roots: ['packages/test-reach/src', 'packages/core/src'], env: { MARONN_REACH: '1' } });
    expect(config.setupFiles).toEqual([fileURLToPath(new URL('./vitest-setup.js', import.meta.url))]);
    expect(/** @type {unknown[]} */ (config.reporters).at(-2)).toEqual([
      fileURLToPath(new URL('./vitest-reporter.js', import.meta.url)),
      { outputFile: `${reports}/vitest/demo.json`, repositoryRoot: repositoryRoot(), reachFile: `${reports}/reach/vitest-demo.jsonl` },
    ]);
    expect(config.fsModuleCache).toBe(false);
    expect(config.coverage).toMatchObject({
      enabled: true,
      provider: 'istanbul',
      instrumenter: sourceMappedInstrumenter,
      include: ['src/**/*.{js,jsx,ts,tsx,mjs,mts}', '../core/src/**/*.{js,jsx,ts,tsx,mjs,mts}'],
      allowExternal: true,
      reportsDirectory: `${reports}/coverage/vitest/demo`,
      reporter: [['lcovonly', { file: 'lcov.info', projectRoot: repositoryRoot() }]],
    });
  });

  it('should add the recorder of the exchanges after the reach setup file, and the exchanges file, with MARONN_REACH=1', () => {
    const config = testReports({ root: PACKAGE, name: 'demo', roots: ['packages/core/src'], exchanges: './src/support/record.ts', env: { MARONN_TEST_REPORTS: '/reports', MARONN_REACH: '1' } });
    expect(config.setupFiles).toEqual([fileURLToPath(new URL('./vitest-setup.js', import.meta.url)), `${PACKAGE}/src/support/record.ts`]);
    expect(/** @type {unknown[]} */ (config.reporters).at(-2)).toEqual([
      fileURLToPath(new URL('./vitest-reporter.js', import.meta.url)),
      { outputFile: '/reports/vitest/demo.json', repositoryRoot: repositoryRoot(), reachFile: '/reports/reach/vitest-demo.jsonl', exchangesFile: '/reports/exchanges/vitest-demo.jsonl' },
    ]);
  });

  it('should leave the recorder of the exchanges out when the reach is not measured', () => {
    const config = testReports({ root: PACKAGE, name: 'demo', roots: ['packages/core/src'], exchanges: './src/support/record.ts', env: { MARONN_TEST_REPORTS: '/reports' } });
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

describe('sourceMappedInstrumenter', () => {
  /** The runtime options Vitest's istanbul provider gives a custom instrumenter. */
  const OPTIONS = { coverageVariable: '__VITEST_COVERAGE__', coverageGlobalScope: 'globalThis', coverageGlobalScopeFunc: false, ignoreClassMethods: [] };
  // The code Vite gives Istanbul for a source whose function is on line 5, under a comment and a type: line 1.
  const TRANSFORMED = 'export function greet(name) {\n  return `hello ${name}`;\n}\n';
  // "AAIA" maps line 1, column 0 of the transformed code to line 5, column 0 of the source.
  const INPUT_MAP = { version: 3, sources: ['greet.ts'], names: [], mappings: 'AAIA;;' };

  it('should keep the input source map on the coverage of the file it instruments', () => {
    const instrumenter = sourceMappedInstrumenter(OPTIONS);
    instrumenter.instrumentSync(TRANSFORMED, '/repo/packages/core/src/greet.ts', INPUT_MAP);
    expect(instrumenter.lastFileCoverage().inputSourceMap).toMatchObject({ sources: ['greet.ts'], mappings: 'AAIA;;' });
  });

  it('should put that map into the code the workers run, where the setup file reads it', () => {
    const instrumenter = sourceMappedInstrumenter(OPTIONS);
    const instrumented = instrumenter.instrumentSync(TRANSFORMED, '/repo/packages/core/src/greet.ts', INPUT_MAP);
    expect(instrumented).toContain('inputSourceMap');
    expect(instrumented).toContain('AAIA;;');
  });

  it('should count on the global Vitest gives it', () => {
    const instrumenter = sourceMappedInstrumenter(OPTIONS);
    expect(instrumenter.instrumentSync(TRANSFORMED, '/repo/packages/core/src/greet.ts', INPUT_MAP)).toContain('__VITEST_COVERAGE__');
  });
});
