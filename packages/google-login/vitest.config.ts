import { testReports } from '@maronn-openid-connect/test-reach/vitest';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // core / experimental は Edge Runtime 環境（Web 標準 API のみ）でテストするが、
    // このパッケージは ID トークンの検証を Google 公式の google-auth-library に委ねており、
    // 同ライブラリが Node.js の API（http / crypto など）を前提にするため Node 環境でテストする。
    environment: 'node',
    globals: false,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/',
        'dist/',
        '**/*.test.ts',
        '**/*.spec.ts',
      ],
    },
    include: ['src/**/*.{test,spec}.{js,ts}'],
    // MARONN_REACH=1: the functions each test runs, kept to these roots of the
    // function catalog. MARONN_TEST_REPORTS: the JSON and JUnit reports.
    ...testReports({ root: import.meta.url, roots: ['packages/google-login/src'] }),
  },
});
