import { describe, it, expect } from 'vitest';
import { extractProvider } from '../generate.js';
import { parseImports } from '../extract/source.js';
import { FEATURE_CONFIG_KEYS, type OidcFeatureConfig } from '../registry.js';

const EVERY_FEATURE = Object.fromEntries(FEATURE_CONFIG_KEYS.map((name) => [name, true])) as unknown as OidcFeatureConfig;

/** The packages of the frameworks, as the specifiers of their imports. */
const FRAMEWORK_PACKAGE = /^(?:hono|@hono\/[^/]+|express|fastify|next)(?:\/|$)/;
/** The JSX runtime the screens of hono, express and fastify are written in: it renders to a string and knows no request. */
const TEMPLATE_MODULES = new Set(['hono/jsx', 'hono/jsx/jsx-runtime', 'hono/html']);

/** The files of the output that import a framework, by path, with what they import of it. */
function frameworkImportsOf(framework: string): [string, string[]][] {
  return extractProvider({ framework, features: EVERY_FEATURE })
    .map((file): [string, string[]] => [
      file.path,
      parseImports(file.content)
        .map((declaration) => declaration.specifier)
        .filter((specifier) => FRAMEWORK_PACKAGE.test(specifier) && !TEMPLATE_MODULES.has(specifier)),
    ])
    .filter(([, specifiers]) => specifiers.length > 0);
}

// Moving the provider to another framework is replacing one file, so no other file of the output may know the framework.
describe('the file of the framework', () => {
  it('should be the only file of the Hono output that imports the framework', () => {
    expect(frameworkImportsOf('hono')).toEqual([['hono.ts', ['hono', 'hono/utils/http-status']]]);
  });

  it('should be the only file of the Express output that imports the framework', () => {
    expect(frameworkImportsOf('express')).toEqual([['express.ts', ['express']]]);
  });

  it('should be the only file of the Fastify output that imports the framework', () => {
    expect(frameworkImportsOf('fastify')).toEqual([['fastify.ts', ['fastify']]]);
  });

  // oidc-error/page.tsx is a page of the App Router itself: it takes the type of its metadata.
  it('should be the only file under _oidc-provider/ of the Next.js output that imports the framework', () => {
    expect(frameworkImportsOf('nextjs')).toEqual([
      ['_oidc-provider/nextjs.ts', ['next/headers', 'next/navigation', 'next/script']],
      ['oidc-error/page.tsx', ['next']],
    ]);
  });

  it('should be the only difference between the files of the Hono, Express and Fastify outputs', () => {
    const [hono, express, fastify] = ['hono', 'express', 'fastify'].map(
      (framework) => new Map(extractProvider({ framework, features: EVERY_FEATURE }).map((file) => [file.path, file.content])),
    ) as [Map<string, string>, Map<string, string>, Map<string, string>];
    const differingFrom = (other: ReadonlyMap<string, string>): string[] =>
      [...new Set([...hono.keys(), ...other.keys()])].filter((path) => hono.get(path) !== other.get(path)).sort();

    expect(differingFrom(express)).toEqual(['express.ts', 'hono.ts', 'node-adapter.ts']);
    expect(differingFrom(fastify)).toEqual(['fastify.ts', 'hono.ts', 'node-adapter.ts']);
  });
});
