import { describe, expect, it } from 'vitest';
import { withContent, type GeneratedFile } from '../generated-file.js';
import { generateProvider } from '../generate.js';
import { configureFapi2, selectFapi2Features } from '../presets.js';
import { DEFAULT_FEATURES, FEATURE_CONFIG_KEYS, FEATURE_REGISTRY, featureKeyOf, type OidcFeatureConfig } from '../registry.js';

const every = Object.fromEntries(FEATURE_CONFIG_KEYS.map((key) => [key, true])) as unknown as OidcFeatureConfig;
const functionsOf = (file: GeneratedFile | undefined) => file?.changedBy?.map((change) => change.function);

describe('withContent', () => {
  it('should record the function and the content it was given', () => {
    const file = withContent(withContent({ path: 'a.ts', content: 'one' }, 'cli:a.ts#first', 'two'), 'cli:a.ts#second', 'three');
    expect(file).toEqual({
      path: 'a.ts',
      content: 'three',
      changedBy: [
        { function: 'cli:a.ts#first', before: 'one' },
        { function: 'cli:a.ts#second', before: 'two' },
      ],
    });
  });

  it('should record nothing for a function that left the content as it was', () => {
    const file = { path: 'a.ts', content: 'one' };
    expect(withContent(file, 'cli:a.ts#first', 'one')).toBe(file);
  });
});

describe('the record of a generation', () => {
  it.each([
    { framework: 'hono', base: '', source: 'hono:oidc-provider/' },
    { framework: 'nextjs', base: '_oidc-provider/', source: 'nextjs:app/_oidc-provider/' },
  ])('should name the source and the functions that changed a file of $framework', ({ framework, base, source }) => {
    const files = new Map(generateProvider({ framework, features: { ...DEFAULT_FEATURES }, scopes: ['reports.read'] }).files.map((file) => [file.path, file]));
    const token = files.get(`${base}endpoints/token/pipeline.ts`);
    expect(token?.source).toBe(`${source}endpoints/token/pipeline.ts`);
    expect(functionsOf(token)).toContain('cli:generate.ts#transformPipeline');
    expect(functionsOf(files.get(`${base}features/enabled.ts`))).toContain('cli:generate.ts#renderEnabledFeatures');
    expect(functionsOf(files.get(`${base}scopes.ts`))).toEqual(['cli:generate.ts#renderCustomScopes']);
    expect(functionsOf(files.get(`${base}endpoints/token/endpoint.ts`))).toContain('cli:generate.ts#endpointForOutput');
    expect(files.get(`${base}core/client-auth.ts`)?.source).toBe('core:client-auth.ts');
    expect(files.get(`${base}step-values.ts`)?.source).toBeUndefined();
    expect(functionsOf(files.get(`${base}step-values.ts`))).toEqual(['cli:steps/steps.ts#renderStepValues']);
  });

  // The pipelines hold every feature, so a generation with all of them removes nothing.
  it('should name no function for a file the run writes as the app has it', () => {
    const files = generateProvider({ framework: 'hono', features: { ...every } }).files;
    expect(files.filter((file) => file.path.endsWith('pipeline.ts')).flatMap((file) => functionsOf(file) ?? [])).toEqual([]);
  });

  it('should name the preset that configures a file', () => {
    const enable: string[] = [];
    const disable: string[] = [];
    selectFapi2Features(enable, disable);
    const features = Object.fromEntries(FEATURE_REGISTRY.map(({ id }) => [featureKeyOf(id), enable.includes(id)])) as unknown as OidcFeatureConfig;
    const files = generateProvider({ framework: 'hono', features }).files;
    configureFapi2(files, features);
    expect(functionsOf(files.find((file) => file.path === 'config.ts'))).toContain('cli:presets.ts#configureFapi2');
  });
});
