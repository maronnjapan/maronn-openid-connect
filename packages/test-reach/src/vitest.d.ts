import type { CoverageInstrumenter, InlineConfig, InstrumenterOptions } from 'vitest/node';

/** The options of testReports(). */
export interface TestReportsOptions {
  /** The URL of the vitest.config (import.meta.url), or the directory of the package. */
  root: string | URL;
  /** The name of the report files; the package name without its scope by default. */
  name?: string;
  /** The repository paths of the function catalog roots the package's tests reach; none for the tools (reports only). */
  roots?: string[];
  /**
   * The setup file that installs the recorder of the HTTP exchanges of the package's framework (relative to the
   * package): added after the setup file of the reach when the reach is measured, with exchanges/vitest-<name>.jsonl.
   */
  exchanges?: string;
  /** The environment to read MARONN_REACH and MARONN_TEST_REPORTS from; process.env by default. */
  env?: Record<string, string | undefined>;
}

/** The part of a Vitest `test` config testReports() returns. */
export type TestReportsConfig = Pick<InlineConfig, 'includeTaskLocation' | 'reporters' | 'setupFiles' | 'fsModuleCache' | 'coverage'>;

/** The reporters, coverage and setup files of the reports and the reach; an empty object when both are off. */
export declare function testReports(options: TestReportsOptions): TestReportsConfig;

/**
 * The instrumenter of a measured run: Istanbul's, with the options Vitest's provider gives its own, but keeping
 * the input source map on the coverage of each file, which the setup file and the recorder read in the workers.
 */
export declare function sourceMappedInstrumenter(options: InstrumenterOptions): CoverageInstrumenter;
