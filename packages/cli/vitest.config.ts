import { testReports } from '@maronn-openid-connect/test-reach/vitest';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.spec.ts'],
    // MARONN_TEST_REPORTS (or MARONN_REACH=1): the JSON and JUnit reports.
    ...testReports({ root: import.meta.url }),
    // A generate test writes whole providers, one for each framework in some; in CI, beside the tests of the other packages, it can take longer than the default 5 seconds.
    testTimeout: 30_000,
  },
});
