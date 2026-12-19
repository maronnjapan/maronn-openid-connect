/**
 * `pnpm run build` (after tsc): copy the sources of extract.json into
 * templates/<source>/ and bake the catalog of each root into
 * templates/<source>/<root>.catalog.json, so the published package can
 * generate without apps/. The libraries the generated code holds (an
 * `output` in extract.json: core) are copied into templates/<library>/, tests
 * left out, so it can generate without packages/ too. The function catalog of
 * every library and source (functions.ts) is baked into
 * templates/functions.catalog.json, so `explain` works without the sources of
 * the packages.
 *
 * Usage: node dist/extract/collect.js
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { analyzeFunctions } from './functions.js';
import { buildSourceCatalog } from './meta.js';
import {
  FUNCTION_CATALOG_FILE,
  PACKAGE_ROOT,
  filesUnderRoot,
  readExtractionDefinition,
  readFunctionRoots,
  readLibraryFiles,
  readSourceFiles,
} from './templates.js';

export function collectTemplates(packageRoot = PACKAGE_ROOT): string[] {
  const definition = readExtractionDefinition(packageRoot);
  const templatesRoot = join(packageRoot, 'templates');
  rmSync(templatesRoot, { recursive: true, force: true });
  const written: string[] = [];
  for (const name of Object.keys(definition.sources)) {
    const files = readSourceFiles(name, definition, packageRoot);
    for (const [path, content] of files) {
      const target = join(templatesRoot, name, path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content);
      written.push(`${name}/${path}`);
    }
    // The catalog describes the steps and endpoints of a root: generation, graph and --flow read it.
    const roots = new Set(
      Object.values(definition.frameworks)
        .filter((framework) => framework.source === name)
        .map((framework) => framework.root),
    );
    for (const root of roots) {
      const catalog = buildSourceCatalog(filesUnderRoot(files, root));
      writeFileSync(join(templatesRoot, name, `${root}.catalog.json`), `${JSON.stringify(catalog, null, 2)}\n`);
      written.push(`${name}/${root}.catalog.json`);
    }
  }
  for (const [name, library] of Object.entries(definition.libraries ?? {})) {
    if (library.output === undefined) continue;
    if (definition.sources[name] !== undefined) {
      throw new Error(`extract.json names both a source and a library "${name}": their templates would share templates/${name}/`);
    }
    const files = readLibraryFiles(name, definition, packageRoot);
    if (files === undefined) {
      throw new Error(`The sources of the library "${name}" are missing: the templates are copied from the repository`);
    }
    for (const [path, content] of files) {
      const target = join(templatesRoot, name, path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content);
      written.push(`${name}/${path}`);
    }
  }
  const functionRoots = readFunctionRoots(definition, packageRoot);
  if (functionRoots === undefined) {
    throw new Error('The sources of the libraries are missing: the function catalog is baked from the repository');
  }
  const project = analyzeFunctions(functionRoots);
  // Compact: the catalog is read by the CLI, not by people, and it is the largest file of the package.
  writeFileSync(join(templatesRoot, FUNCTION_CATALOG_FILE), `${JSON.stringify(project.catalog)}\n`);
  written.push(FUNCTION_CATALOG_FILE);
  return written;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const written = collectTemplates();
  console.log(`Collected ${written.length} template files into templates/`);
}
