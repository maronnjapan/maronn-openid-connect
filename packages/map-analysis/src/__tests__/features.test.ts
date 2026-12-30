import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadCli, type Cli } from '../cli.js';
import { featureOfPath, sourceFeatureRanges } from '../features.js';

let cli: Cli;
beforeAll(async () => {
  cli = await loadCli(resolve(fileURLToPath(new URL('.', import.meta.url)), '../../../cli/dist'));
});

describe('feature ownership', () => {
  it('should recognize provider and library implementations without marking shared code', () => {
    for (const path of [
      'apps/hono/src/oidc-provider/features/par/endpoints/par/pipeline.ts',
      'apps/nextjs/src/app/_oidc-provider/features/par/config.ts',
      'apps/nextjs/src/app/(par)/par/route.ts',
      'packages/experimental/src/par/validate.ts',
    ]) expect(featureOfPath(path, cli.features)).toBe('par');
    // An extension whose code is all in the generated code, and one with a package of its own.
    for (const path of [
      'apps/hono/src/oidc-provider/features/dpop/proof.ts',
      'apps/nextjs/src/app/_oidc-provider/features/dpop/proof.ts',
    ]) expect(featureOfPath(path, cli.features)).toBe('dpop');
    expect(featureOfPath('packages/google-login/src/id-token.ts', cli.features)).toBe('google-login');
    for (const path of [
      'apps/hono/src/oidc-provider/endpoints/authorize/pipeline.ts',
      'packages/core/src/client-auth.ts',
      'apps/hono/src/oidc-provider/features/not-registered/file.ts',
      'tests/e2e/specs/pushed-authorization-requests.spec.ts',
    ]) expect(featureOfPath(path, cli.features)).toBeUndefined();
  });

  it('should mark the steps of the features a shared pipeline runs, those inside another step too', () => {
    const steps = [
      { id: 'resolve-par', feature: 'par', start: 2, end: 2 },
      { id: 'validate', start: 4, end: 8, steps: [{ id: 'enforce-par', feature: 'par', start: 6, end: 7 }] },
      { id: 'elsewhere', feature: 'not-registered', start: 9, end: 9 },
    ];

    expect(sourceFeatureRanges('apps/nextjs/src/app/_oidc-provider/endpoints/authorize/pipeline.ts', '\n'.repeat(10), cli.features, steps)).toEqual([
      { feature: 'par', lines: [2, 2] },
      { feature: 'par', lines: [6, 7] },
    ]);
  });

  it('should mark the whole owned file while leaving the surrounding shared file unowned', () => {
    const code = '// helper\nexport function validate() {}';
    expect(sourceFeatureRanges('packages/experimental/src/par/validate.ts', code, cli.features, [])).toEqual([{ feature: 'par', lines: [1, 2] }]);
    expect(sourceFeatureRanges('packages/experimental/src/par/validate.ts', `${code}\n`, cli.features, [])).toEqual([{ feature: 'par', lines: [1, 2] }]);
    expect(sourceFeatureRanges('packages/experimental/src/par/empty.ts', '', cli.features, [])).toEqual([]);
    expect(sourceFeatureRanges('packages/core/src/client-auth.ts', code, cli.features, [])).toEqual([]);
    expect(sourceFeatureRanges('apps/nextjs/src/app/par/route.ts', code, cli.features, [], 'par')).toEqual([{ feature: 'par', lines: [1, 2] }]);
  });
});
