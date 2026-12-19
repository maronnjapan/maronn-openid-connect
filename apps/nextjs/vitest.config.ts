import { fileURLToPath } from 'node:url';
import { testReports } from '@maronn-openid-connect/test-reach/vitest';
import { defineConfig } from 'vitest/config';

const packages = fileURLToPath(new URL('../../packages/', import.meta.url));

export default defineConfig({
  resolve: {
    // The workspace packages resolve to their dist/ through package.json, so
    // the tests would need a build first. Point them at the sources instead.
    alias: [
      {
        find: /^@maronn-openid-connect\/experimental\/(.+)$/,
        replacement: `${packages}experimental/src/$1/index.ts`,
      },
      { find: /^@maronn-openid-connect\/google-login$/, replacement: `${packages}google-login/src/index.ts` },
      {
        find: /^@maronn-openid-connect\/google-login\/sign-in$/,
        replacement: `${packages}google-login/src/sign-in.ts`,
      },
    ],
  },
  test: {
    globals: false,
    include: ['src/**/*.test.{ts,tsx}'],
    // _oidc-provider/provider.ts opens the key-value store of db/kv/instance.ts
    // when it is imported: keep it in memory so no test writes a file, and fix
    // the issuer to the one of test-support/context.ts.
    env: {
      OIDC_SQLITE_PATH: ':memory:',
      OIDC_ISSUER: 'https://op.example.com',
    },
    // MARONN_REACH=1: the functions each test runs, kept to these roots of the
    // function catalog (core sits in apps/hono: _oidc-provider/core/index.ts
    // re-exports it). MARONN_TEST_REPORTS: the JSON and JUnit reports.
    ...testReports({
      root: import.meta.url,
      roots: ['apps/nextjs/src/app', 'apps/hono/src/oidc-provider/core', 'packages/experimental/src', 'packages/google-login/src'],
    }),
  },
});
