import { fileURLToPath } from 'node:url';
import { testReports } from '@maronn-openid-connect/test-reach/vitest';
import { configDefaults, defineConfig } from 'vitest/config';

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
    // MARONN_REACH=1: the functions each test runs, kept to these roots of the
    // function catalog, and the requests the tests send to the app with what
    // ran while it answered (the recorder of `exchanges`).
    // MARONN_TEST_REPORTS: the JSON and JUnit reports.
    ...testReports({
      root: import.meta.url,
      roots: ['apps/hono/src/oidc-provider', 'apps/hono/src/web', 'packages/experimental/src', 'packages/google-login/src'],
      exchanges: './src/test-support/record-exchanges.ts',
    }),
    projects: [
      {
        extends: true,
        test: {
          name: 'app',
          include: ['src/**/*.test.{ts,tsx}'],
          exclude: [...configDefaults.exclude, 'src/oidc-provider/core/**'],
        },
      },
      {
        // core runs in the generated code of every runtime, Cloudflare Workers
        // and Vercel Edge included. Its tests run in the Edge Runtime, and
        // tsconfig.core.json type-checks its sources without the Node.js types.
        extends: true,
        test: {
          name: 'core',
          include: ['src/oidc-provider/core/**/*.test.ts'],
          environment: 'edge-runtime',
        },
      },
    ],
  },
});
