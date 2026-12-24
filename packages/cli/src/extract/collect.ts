/**
 * `pnpm run build` (after tsc): copy the sources of extract.json into
 * templates/<source>/ and bake the catalog of each root into
 * templates/<source>/<root>.catalog.json, so the published package can
 * generate without apps/ (core comes with the Hono source, in
 * templates/hono/oidc-provider/core/). The function catalog of every library
 * and source (functions.ts) is baked into templates/functions.catalog.json, so
 * `explain` works without the sources of the packages.
 *
 * The copies carry no note marker (comments.ts): the published package has no
 * comments file for a marker to name, and the baked catalogs already hold
 * what the comments file says, in the language of the build (COMMENTS_LANG). The function catalog is baked from the same
 * text, so the line of a card is the line of the generated code.
 *
 * Usage: node dist/extract/collect.js
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { withoutNoteMarkers } from './comments.js';
import { analyzeFunctions } from './functions.js';
import { buildSourceCatalog } from './meta.js';
import {
  FUNCTION_CATALOG_FILE,
  PACKAGE_ROOT,
  filesUnderRoot,
  readExtractionDefinition,
  readFunctionRoots,
  readSourceComments,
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
      writeFileSync(target, withoutNoteMarkers(content));
      written.push(`${name}/${path}`);
    }
    // The catalog describes the steps and endpoints of a root: generation, graph and --flow read it.
    const roots = new Set(
      Object.values(definition.frameworks)
        .filter((framework) => framework.source === name)
        .map((framework) => framework.root),
    );
    for (const root of roots) {
      const catalog = buildSourceCatalog(filesUnderRoot(files, root), filesUnderRoot(readSourceComments(name, definition, packageRoot, files.keys()), root));
      writeFileSync(join(templatesRoot, name, `${root}.catalog.json`), `${JSON.stringify(catalog, null, 2)}\n`);
      written.push(`${name}/${root}.catalog.json`);
    }
  }
  const functionRoots = readFunctionRoots(definition, packageRoot);
  if (functionRoots === undefined) {
    throw new Error('The sources of the libraries are missing: the function catalog is baked from the repository');
  }
  const project = analyzeFunctions(functionRoots.map((root) => ({ ...root, files: new Map([...root.files].map(([path, content]) => [path, withoutNoteMarkers(content)])) })));
  // Compact: the catalog is read by the CLI, not by people, and it is the largest file of the package.
  writeFileSync(join(templatesRoot, FUNCTION_CATALOG_FILE), `${JSON.stringify(project.catalog)}\n`);
  written.push(FUNCTION_CATALOG_FILE);
  return written;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const written = collectTemplates();
  console.log(`Collected ${written.length} template files into templates/`);
}
