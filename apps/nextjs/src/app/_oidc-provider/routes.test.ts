import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ProviderRoute } from './endpoints/handler';

// Next.js takes the path of an endpoint from the directory of its route.ts and
// its methods from the exports of that file, so both are written a second time
// beside the ProviderRoute of the endpoint. These tests keep the two the same.

const PROVIDER = dirname(fileURLToPath(import.meta.url));
const APP = dirname(PROVIDER);

/** The files below a directory whose name matches. */
function filesBelow(directory: string, name: RegExp): string[] {
  return readdirSync(directory, { recursive: true, encoding: 'utf8' })
    .filter((path) => name.test(path))
    .map((path) => join(directory, path))
    .sort();
}

/** The path a file of app/ answers: its directory without the route groups. */
function pathOf(file: string): string {
  return '/' + relative(APP, dirname(file)).split('/').filter((segment) => !/^\(.*\)$/.test(segment)).join('/');
}

/** The module and the name a file of app/ takes its endpoint from, `import { tokenRoute } from '…'`. */
function endpointOf(file: string): { module: string; name: string } {
  const [, name, module] = /import \{ (\w+) \} from '([^']+\/(?:pipeline|page))';/.exec(readFileSync(file, 'utf8'))!;
  return { name: name!, module: join(dirname(file), module!) };
}

const ROUTE_FILES = filesBelow(APP, /(^|\/)route\.ts$/);
const PAGE_FILES = ['login', 'consent'].map((name) => join(APP, name, 'page.tsx'));

describe('The route.ts files', () => {
  it.each(ROUTE_FILES.map((file) => [pathOf(file), file]))('should serve %s with the path and the methods of its endpoint', async (path, file) => {
    const { module, name } = endpointOf(file);
    const route = (await import(module))[name] as ProviderRoute;

    const { dynamic, runtime, ...handlers } = await import(file);

    expect(route.path).toBe(path);
    expect(Object.keys(handlers).sort()).toEqual(
      [...Object.keys(route.handlers), ...(route.cors === undefined ? [] : ['OPTIONS'])].sort(),
    );
    expect({ dynamic, runtime }).toEqual({ dynamic: 'force-dynamic', runtime: 'nodejs' });
  });

  it('should serve every route the endpoints export', async () => {
    const modules = filesBelow(PROVIDER, /\/endpoints\/[^/]+\/(pipeline|page)\.tsx?$|^endpoints\/[^/]+\/(pipeline|page)\.tsx?$/);
    const exported = await Promise.all(modules.map((module) => import(module)));

    const paths = exported.flatMap((module) =>
      Object.entries<ProviderRoute>(module).filter(([name]) => name.endsWith('Route')).map(([, route]) => route.path),
    );

    expect(paths.sort()).toEqual(ROUTE_FILES.map(pathOf).sort());
  });
});

describe('The page.tsx files', () => {
  it.each(PAGE_FILES.map((file) => [pathOf(file), file]))('should serve %s with the path of its page', async (path, file) => {
    const { module, name } = endpointOf(file);

    expect((await import(module))[name].path).toBe(path);
    expect((await import(file)).dynamic).toBe('force-dynamic');
  });
});
