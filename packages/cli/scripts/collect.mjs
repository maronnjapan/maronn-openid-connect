/**
 * `pnpm run build` (after tsc): write templates/, what the published package
 * generates and explains from without apps/.
 *
 * - templates/<source>/: the files of every source of extract.json (core comes
 *   with the Hono source, in templates/hono/oidc-provider/core/). The copies
 *   carry no note marker (src/extract/comments.ts): the published package has
 *   no comments file for a marker to name.
 * - templates/<source>/<root>.catalog.json: the steps and endpoints of each
 *   root, with what the comments file says of them, in the language of the
 *   build (COMMENTS_LANG).
 * - templates/graph.json: the functions of every library and source and their
 *   relations (src/extract/graph.ts), read with the TypeScript compiler by
 *   packages/code-graph. The compiler reads the copies, so the lines of the
 *   graph are the lines of the generated code.
 * - templates/steps.json: the lines of the steps each pipeline runs
 *   (packages/code-graph/src/steps.ts), where the generator cuts it
 *   (src/steps/pieces.ts), with a digest of the text they were read from.
 *
 * This is a script and not a module of src/: packages/code-graph is private,
 * and nothing the package publishes may import it.
 *
 * Usage: node scripts/collect.mjs
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { holdsSteps, readRelations, readRoots } from '@maronn-openid-connect/code-graph';
import { firstParagraphOf, withoutNoteMarkers } from '../dist/extract/comments.js';
import { describeFunctions } from '../dist/extract/functions.js';
import { buildCodeGraph } from '../dist/extract/graph.js';
import { buildSourceCatalog } from '../dist/extract/meta.js';
import { joinLinesFlat } from '../dist/extract/prose.js';
import {
  CODE_GRAPH_FILE,
  PACKAGE_ROOT,
  STEPS_FILE,
  filesUnderRoot,
  readExtractionDefinition,
  readFunctionRoots,
  readSourceComments,
  readSourceFiles,
  stepDigestOf,
} from '../dist/extract/templates.js';

const definition = readExtractionDefinition();
const templates = join(PACKAGE_ROOT, 'templates');
let written = 0;

function write(path, text) {
  const target = join(templates, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
  written += 1;
}

/** The files of the sources, and the steps and endpoints of each root. */
function collectSources() {
  for (const name of Object.keys(definition.sources)) {
    const files = readSourceFiles(name, definition);
    for (const [path, content] of files) write(`${name}/${path}`, withoutNoteMarkers(content));
    const roots = new Set(Object.values(definition.frameworks).filter((framework) => framework.source === name).map((framework) => framework.root));
    for (const root of roots) {
      const catalog = buildSourceCatalog(filesUnderRoot(files, root), filesUnderRoot(readSourceComments(name, definition, PACKAGE_ROOT, files.keys()), root));
      write(`${name}/${root}.catalog.json`, `${JSON.stringify(catalog, null, 2)}\n`);
    }
  }
}

/** The functions and their relations, and the steps of the pipelines. */
function collectGraph() {
  const functionRoots = readFunctionRoots(definition);
  if (functionRoots === undefined) throw new Error('The sources of the libraries are missing: the graph is read from the repository');
  const copies = functionRoots.map((root) => ({ ...root, files: new Map([...root.files].map(([path, content]) => [path, withoutNoteMarkers(content)])) }));
  const overlay = new Map();
  for (const root of functionRoots) {
    for (const [path, content] of copies.find((copy) => copy.name === root.name).files) {
      if (content !== root.files.get(path)) overlay.set(resolve(PACKAGE_ROOT, root.directory, path), content);
    }
  }
  const repository = resolve(PACKAGE_ROOT, '../..');
  const comments = new Map(functionRoots.map((root) => [root.name, root.comments]));
  const relations = readRelations({
    repository,
    roots: readRoots(repository, definition, relative(repository, PACKAGE_ROOT).split('\\').join('/')),
    overlay,
    paragraph: (text) => joinLinesFlat(firstParagraphOf(text)),
    docOf: (root, module, name) => comments.get(root)?.get(module)?.docs.get(name),
  });
  // Compact: the graph is read by the CLI, not by people, and it is the largest file of the package.
  write(CODE_GRAPH_FILE, `${JSON.stringify(buildCodeGraph(describeFunctions(copies), relations))}\n`);
  const pipelinesOf = ({ name, files }) =>
    [...files].filter(([path]) => holdsSteps(path)).map(([path, content]) => [path, { digest: stepDigestOf(content), steps: relations.steps.get(`${name}:${path}`) ?? [] }]);
  const sources = copies.filter(({ name }) => definition.sources[name] !== undefined);
  write(STEPS_FILE, `${JSON.stringify(Object.fromEntries(sources.map((source) => [source.name, Object.fromEntries(pipelinesOf(source))])))}\n`);
}

rmSync(templates, { recursive: true, force: true });
collectSources();
collectGraph();
console.log(`Collected ${written} template files into templates/`);
