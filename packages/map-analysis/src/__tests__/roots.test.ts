import { describe, expect, it } from 'vitest';
import { isTestPath, moduleOf, overlayConfigs, readRoots, rootPaths, rootPlaces, type ExtractionDefinition, type RootFiles } from '../roots.js';

/** The files of a repository held in memory (path → text). */
function filesOf(files: Record<string, string>): RootFiles {
  return {
    exists: (path) => files[path] !== undefined,
    read: (path) => {
      const text = files[path];
      if (text === undefined) throw new Error(`No file ${path}`);
      return text;
    },
  };
}

/** extract.json as this repository writes it: core in the source hono, experimental a package. */
const DEFINITION: ExtractionDefinition = {
  sources: { hono: { directory: '../../apps/hono/src', include: ['oidc-provider', 'web'], exclude: ['\\.test\\.tsx?$'] } },
  libraries: {
    core: { directory: '../../apps/hono/src/oidc-provider/core', exclude: ['\\.test\\.tsx?$'] },
    experimental: { package: '@maronn-openid-connect/experimental', directory: '../experimental/src', exclude: [] },
  },
  frameworks: { hono: { source: 'hono', root: 'oidc-provider', layout: 'hono', files: {} } },
};

const FILES = filesOf({
  'apps/hono/tsconfig.json': '{}',
  'packages/experimental/tsconfig.json': '{}',
  'packages/experimental/package.json': JSON.stringify({ exports: { './ciba': { types: './dist/ciba/index.d.ts' } } }),
});

describe('readRoots', () => {
  it('should read the libraries first, core in the source hono with the project of apps/hono and no package', () => {
    const roots = readRoots('/repository', DEFINITION, 'packages/cli', FILES);
    expect(roots.map(({ name, directory, project, library }) => ({ name, directory, project, library }))).toEqual([
      { name: 'core', directory: 'apps/hono/src/oidc-provider/core', project: 'apps/hono', library: { exports: {} } },
      { name: 'experimental', directory: 'packages/experimental/src', project: 'packages/experimental', library: { name: '@maronn-openid-connect/experimental', exports: { './ciba': 'src/ciba/index.ts' } } },
      { name: 'hono', directory: 'apps/hono/src', project: 'apps/hono', library: undefined },
    ]);
    // A file of core is core's, not hono's; a test of it is no module.
    expect(moduleOf(roots, 'apps/hono/src/oidc-provider/core/client-auth.ts')).toEqual({ root: 'core', module: 'client-auth.ts' });
    expect(moduleOf(roots, 'apps/hono/src/oidc-provider/core/client-auth.test.ts')).toBeUndefined();
    expect(moduleOf(roots, 'apps/hono/src/oidc-provider/app.ts')).toEqual({ root: 'hono', module: 'oidc-provider/app.ts' });
  });

  it('should send the package names of the libraries to their sources, and none for core', () => {
    const roots = readRoots('/repository', DEFINITION, 'packages/cli', FILES);
    const configs = overlayConfigs('/repository', roots, new Map([['core', ['index.ts']], ['hono', ['oidc-provider/app.ts']]]));
    const hono = JSON.parse(configs.get('/repository/apps/hono/tsconfig.map-analysis.json') as string) as { compilerOptions: { paths: Record<string, string[]> }; files: string[] };
    expect(hono.compilerOptions.paths).toEqual({ '@maronn-openid-connect/experimental/ciba': ['../../packages/experimental/src/ciba/index.ts'] });
    expect(hono.files).toEqual(['./src/oidc-provider/core/index.ts', './src/oidc-provider/app.ts']);
  });
});

describe('rootPlaces and rootPaths', () => {
  it('should place the roots without reading a file, and give the directories of their files', () => {
    expect(rootPlaces(DEFINITION).map(({ name, directory, include }) => ({ name, directory, include }))).toEqual([
      { name: 'core', directory: 'apps/hono/src/oidc-provider/core', include: undefined },
      { name: 'experimental', directory: 'packages/experimental/src', include: undefined },
      { name: 'hono', directory: 'apps/hono/src', include: ['oidc-provider', 'web'] },
    ]);
    expect(rootPaths(rootPlaces(DEFINITION))).toEqual(['apps/hono/src/oidc-provider/core', 'packages/experimental/src', 'apps/hono/src/oidc-provider', 'apps/hono/src/web']);
  });
});

describe('isTestPath', () => {
  it('should take the tests and specs of Vitest and Playwright and the feature files as tests', () => {
    const paths = [
      'packages/core/src/client-auth.test.ts',
      'apps/nextjs/src/app/(consent)/consent/page.test.tsx',
      'tests/e2e/specs/auth-code-flow.spec.ts',
      '.github/scripts/verify-ci-gate.test.mjs',
      'tests/features/token/client-authentication.feature',
    ];
    expect(paths.filter(isTestPath)).toEqual(paths);
  });

  it('should leave out the sources, the helpers of the tests and the documents', () => {
    const paths = ['packages/core/src/client-auth.ts', 'apps/hono/src/test-support/app.ts', 'packages/core/src/test-helpers.ts', 'apps/map/docs/design-test-catalog.md', 'tests/e2e/playwright.config.ts'];
    expect(paths.filter(isTestPath)).toEqual([]);
  });
});
