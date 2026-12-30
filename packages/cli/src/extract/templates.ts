/**
 * The source files the generator extracts from, as extract.json describes
 * them.
 *
 * In the repository the CLI reads them straight from apps/. The published
 * package has no apps/: it carries the copy `pnpm run build` makes in
 * templates/ (scripts/collect.mjs), with the catalog of the steps baked into
 * templates/<source>/<root>.catalog.json. The graph of the functions
 * (graph.ts) and the lines of the steps (steps.json) are read from templates/
 * in both: only the build reads them from the code, with the TypeScript
 * compiler. So a change to a pipeline of an app needs a build before it is
 * generated (readStepRanges() refuses the lines of the code before it).
 * core sits in the Hono source (apps/hono/src/oidc-provider/core/), so it is
 * read with that source: from apps/ in the repository, from templates/hono/ in
 * the published package.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, posix, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CommentIndex, languageOf, parseComments, type CommentFile, type Language } from './comments.js';
import type { FunctionRoot } from './functions.js';
import type { CodeGraph } from './graph.js';
import { buildSourceCatalog, readStepMeta, type SourceCatalog } from './meta.js';
import { parseImports, resolveRelative } from './source.js';
import type { StepRange } from '../steps/pieces.js';

export interface SourceDefinition {
  /** The directory of the source, relative to the package root. */
  directory: string;
  /** The entries of that directory that are extracted. */
  include: string[];
  /** Regular expressions of the paths that are not (the tests). */
  exclude: string[];
  /**
   * The directories of the source whose files are the same as those of
   * another source: directory under this source → that source and the
   * directory under it. A declaration of a file there without words of its
   * own in the comments file (comments.ts) takes those of the same
   * declaration of its twin, so the words of a file both trees hold are
   * written once (`app/_oidc-provider` of Next.js is `oidc-provider` of Hono).
   */
  twins?: Record<string, { source: string; path: string }>;
}

export interface FrameworkDefinition {
  source: string;
  /** The directory under the source that becomes the output directory. */
  root: string;
  layout: 'hono' | 'nextjs';
  /** Files of the root the output leaves out: the file of another framework (hono.ts for Express and Fastify). */
  omit?: string[];
  /** Files placed over the root: output path → path under the source. */
  files: Record<string, string>;
  /**
   * The libraries of another source the output holds: library name → the
   * directory under the root its files go to, in place of the files the
   * framework's source has there. The Next.js app re-exports the core of the
   * Hono app from app/_oidc-provider/core/index.ts; its output holds the files
   * of that core in _oidc-provider/core/ instead.
   */
  libraries?: Record<string, string>;
}

export interface ExtractionDefinition {
  sources: Record<string, SourceDefinition>;
  /** The packages whose functions the graph holds (see graph.ts). */
  libraries?: Record<string, LibraryDefinition>;
  frameworks: Record<string, FrameworkDefinition>;
  /** The comments file of the repository (comments.ts), relative to the package root; absent for a definition without one. */
  comments?: string;
}

/** The root of the CLI package (src/extract/ and dist/extract/ both sit two levels below it). */
export const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));

export function readExtractionDefinition(packageRoot = PACKAGE_ROOT): ExtractionDefinition {
  return JSON.parse(readFileSync(join(packageRoot, 'extract.json'), 'utf-8')) as ExtractionDefinition;
}

/** The files of a source, by path relative to its directory, tests excluded. */
export function readSourceFiles(
  name: string,
  definition: ExtractionDefinition,
  packageRoot = PACKAGE_ROOT,
): Map<string, string> {
  const source = definition.sources[name];
  if (!source) throw new Error(`extract.json has no source "${name}"`);
  const repositoryDirectory = join(packageRoot, source.directory);
  const directory = existsSync(repositoryDirectory) ? repositoryDirectory : join(packageRoot, 'templates', name);
  if (!existsSync(directory)) {
    throw new Error(`The templates of "${name}" are missing: run pnpm run build in packages/cli`);
  }
  const exclude = source.exclude.map((pattern) => new RegExp(pattern));
  const files = new Map<string, string>();
  for (const entry of source.include) {
    for (const file of listFiles(join(directory, entry))) {
      const path = relative(directory, file).split('\\').join('/');
      if (exclude.some((pattern) => pattern.test(path))) continue;
      files.set(path, readFileSync(file, 'utf-8'));
    }
  }
  return files;
}

function listFiles(path: string): string[] {
  if (!existsSync(path)) return [];
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path)
    .sort()
    .flatMap((entry) => (entry === 'node_modules' ? [] : listFiles(join(path, entry))));
}

/** The files under a framework's root, by path relative to that root. */
export function filesUnderRoot<T>(files: ReadonlyMap<string, T>, root: string): Map<string, T> {
  const prefix = `${root}/`;
  const under = new Map<string, T>();
  for (const [path, content] of files) {
    if (path.startsWith(prefix)) under.set(path.slice(prefix.length), content);
  }
  return under;
}

/**
 * The catalog of a source root: the one templates/ carries, or, in the
 * repository, the one its files describe right now.
 */
export function readSourceCatalog(
  name: string,
  root: string,
  files: ReadonlyMap<string, string>,
  definition: ExtractionDefinition,
  packageRoot = PACKAGE_ROOT,
): SourceCatalog {
  const source = definition.sources[name];
  const inRepository = source !== undefined && existsSync(join(packageRoot, source.directory));
  const baked = join(packageRoot, 'templates', name, `${root}.catalog.json`);
  if (!inRepository && existsSync(baked)) {
    return JSON.parse(readFileSync(baked, 'utf-8')) as SourceCatalog;
  }
  return buildSourceCatalog(filesUnderRoot(files, root), filesUnderRoot(readSourceComments(name, definition, packageRoot, files.keys()), root));
}

// ---------------------------------------------------------------------------
// The comments file (comments.ts)

/**
 * The comments file of the repository in one language (the one COMMENTS_LANG
 * names, else Japanese). Undefined for a definition that names no comments
 * file and outside the repository: the published package carries what the
 * comments say in its baked catalogs.
 */
export function readCommentIndex(definition: ExtractionDefinition, packageRoot = PACKAGE_ROOT, language: Language = languageOf()): CommentIndex | undefined {
  if (definition.comments === undefined) return undefined;
  const path = join(packageRoot, definition.comments);
  if (!existsSync(path)) return undefined;
  return new CommentIndex(parseComments(readFileSync(path, 'utf-8')), language);
}

/**
 * The id (`root:module`) the comments file and the code graph name a file of
 * a source by: under the library that holds it (core, inside the Hono
 * source), else under the source.
 */
export function fileIdOf(name: string, path: string, definition: ExtractionDefinition): string {
  const source = definition.sources[name];
  if (!source) throw new Error(`extract.json has no source "${name}"`);
  const place = posix.join(posix.normalize(source.directory), path);
  for (const [library, { directory }] of Object.entries(definition.libraries ?? {})) {
    const within = posix.relative(posix.normalize(directory), place);
    if (within !== '' && !within.startsWith('..')) return `${library}:${within}`;
  }
  return `${name}:${path}`;
}

/** The source file whose words a file of a twin directory takes (SourceDefinition.twins); undefined for a file outside them. */
export function twinOf(name: string, path: string, definition: ExtractionDefinition): { source: string; path: string } | undefined {
  for (const [directory, twin] of Object.entries(definition.sources[name]?.twins ?? {})) {
    if (path.startsWith(`${directory}/`)) return { source: twin.source, path: `${twin.path}/${path.slice(directory.length + 1)}` };
  }
  return undefined;
}

/** The files (`root:module`) a file of a source reads the words of its declarations from: its own, then for a file of a twin directory that of its twin. */
export function commentFilesOf(name: string, path: string, definition: ExtractionDefinition): string[] {
  const files = [fileIdOf(name, path, definition)];
  const twin = twinOf(name, path, definition);
  if (twin !== undefined) files.push(fileIdOf(twin.source, twin.path, definition));
  return files;
}

/**
 * The comments of the files of a source that have the words of a
 * declaration, by the path of the file (relative to the source directory):
 * its own words, and for a file of a twin directory those of its twin. Empty
 * outside the repository.
 *
 * @param paths the files of the source, when the caller has read them
 */
export function readSourceComments(
  name: string,
  definition: ExtractionDefinition,
  packageRoot = PACKAGE_ROOT,
  paths?: Iterable<string>,
  index: CommentIndex | undefined = readCommentIndex(definition, packageRoot),
): Map<string, CommentFile> {
  const comments = new Map<string, CommentFile>();
  if (index === undefined) return comments;
  for (const path of paths ?? readSourceFiles(name, definition, packageRoot).keys()) {
    const file = index.fileOf(commentFilesOf(name, path, definition));
    if (file.docs.size > 0) comments.set(path, file);
  }
  return comments;
}

/** The comments of the files of a library that have the words of a declaration, by the path of the file (relative to the library's directory); none outside the repository. */
export function readLibraryComments(
  name: string,
  definition: ExtractionDefinition,
  packageRoot = PACKAGE_ROOT,
  index: CommentIndex | undefined = readCommentIndex(definition, packageRoot),
): Map<string, CommentFile> {
  if (!definition.libraries?.[name]) throw new Error(`extract.json has no library "${name}"`);
  const comments = new Map<string, CommentFile>();
  for (const file of index?.files() ?? []) {
    if (file.startsWith(`${name}:`)) comments.set(file.slice(name.length + 1), (index as CommentIndex).fileOf([file]));
  }
  return comments;
}

/** The comments of every root of the graph (the libraries and the sources): root → path of the source file under the root → its comments. */
export function readRootComments(definition: ExtractionDefinition, packageRoot = PACKAGE_ROOT): Map<string, Map<string, CommentFile>> {
  const index = readCommentIndex(definition, packageRoot);
  const roots = new Map<string, Map<string, CommentFile>>();
  for (const name of Object.keys(definition.libraries ?? {})) roots.set(name, readLibraryComments(name, definition, packageRoot, index));
  for (const name of Object.keys(definition.sources)) roots.set(name, readSourceComments(name, definition, packageRoot, undefined, index));
  return roots;
}

// ---------------------------------------------------------------------------
// The graph (graph.ts)

/** A library whose functions the graph holds (extract.json `libraries`). */
export interface LibraryDefinition {
  /**
   * The specifier the apps import the library by: a package the generated
   * code installs from npm (experimental, google-login). Absent for core,
   * which sits in the Hono source: the apps import it by relative paths, and
   * the output holds it.
   */
  package?: string;
  /** The directory of its sources, relative to the package root. */
  directory: string;
  /** Regular expressions of the paths that are left out (the tests). */
  exclude: string[];
}

/** The name of the graph under templates/. */
export const CODE_GRAPH_FILE = 'graph.json';

/** The file of the steps of the pipelines, in templates/. */
export const STEPS_FILE = 'steps.json';

/** The files of a library, by path relative to its source directory; undefined outside the repository. */
export function readLibraryFiles(
  name: string,
  definition: ExtractionDefinition,
  packageRoot = PACKAGE_ROOT,
): Map<string, string> | undefined {
  const library = definition.libraries?.[name];
  if (!library) throw new Error(`extract.json has no library "${name}"`);
  const directory = join(packageRoot, library.directory);
  if (!existsSync(directory)) return undefined;
  const exclude = library.exclude.map((pattern) => new RegExp(pattern));
  const files = new Map<string, string>();
  for (const file of listFiles(directory)) {
    const path = relative(directory, file).split('\\').join('/');
    if (exclude.some((pattern) => pattern.test(path))) continue;
    files.set(path, readFileSync(file, 'utf-8'));
  }
  return files;
}

/**
 * The source that holds a library, and the library's directory under it:
 * core sits at oidc-provider/core in the Hono source.
 *
 * @throws {Error} when no source of extract.json takes the library's directory.
 */
export function sourceOfLibrary(name: string, definition: ExtractionDefinition): { source: string; path: string } {
  const library = definition.libraries?.[name];
  if (!library) throw new Error(`extract.json has no library "${name}"`);
  for (const [sourceName, source] of Object.entries(definition.sources)) {
    const path = posix.relative(posix.normalize(source.directory), posix.normalize(library.directory));
    if (path === '' || path.startsWith('..')) continue;
    if (source.include.some((entry) => path === entry || path.startsWith(`${entry}/`))) return { source: sourceName, path };
  }
  throw new Error(`The library "${name}" sits in no source of extract.json: an output holds only a library a source takes`);
}

/**
 * The files of a library a source holds (core), by path relative to the
 * library's directory, with the tests left out: read with that source, from
 * apps/ in the repository and from templates/<source>/ in the published
 * package.
 */
export function readSourceLibraryFiles(
  name: string,
  definition: ExtractionDefinition,
  packageRoot = PACKAGE_ROOT,
): Map<string, string> {
  const { source, path } = sourceOfLibrary(name, definition);
  const exclude = (definition.libraries?.[name]?.exclude ?? []).map((pattern) => new RegExp(pattern));
  const files = new Map<string, string>();
  for (const [file, content] of readSourceFiles(source, definition, packageRoot)) {
    if (!file.startsWith(`${path}/`)) continue;
    const within = file.slice(path.length + 1);
    if (exclude.some((pattern) => pattern.test(within))) continue;
    files.set(within, content);
  }
  return files;
}

/**
 * The roots the functions are read from: every library and every source of
 * extract.json, each with its directory, so a source leaves the files of a
 * library inside it (core) to that library. Undefined outside the repository
 * (the published package has no library sources; it carries the graph instead).
 */
export function readFunctionRoots(definition: ExtractionDefinition, packageRoot = PACKAGE_ROOT): FunctionRoot[] | undefined {
  const roots: FunctionRoot[] = [];
  const index = readCommentIndex(definition, packageRoot);
  for (const [name, library] of Object.entries(definition.libraries ?? {})) {
    const files = readLibraryFiles(name, definition, packageRoot);
    if (files === undefined) return undefined;
    roots.push({ name, directory: posix.normalize(library.directory), files, comments: readLibraryComments(name, definition, packageRoot, index) });
  }
  for (const name of Object.keys(definition.sources)) {
    const source = definition.sources[name] as SourceDefinition;
    if (!existsSync(join(packageRoot, source.directory))) return undefined;
    const files = readSourceFiles(name, definition, packageRoot);
    roots.push({ name, directory: posix.normalize(source.directory), files, comments: readSourceComments(name, definition, packageRoot, files.keys(), index) });
  }
  return roots;
}

let cachedGraph: CodeGraph | undefined;

/**
 * The graph the build wrote (graph.ts). In the repository too: the relations
 * are those of the code at the last `pnpm run build`.
 */
export function readCodeGraph(packageRoot = PACKAGE_ROOT): CodeGraph {
  if (cachedGraph !== undefined) return cachedGraph;
  const path = join(packageRoot, 'templates', CODE_GRAPH_FILE);
  if (!existsSync(path)) {
    throw new Error(`The graph of the functions is missing: run pnpm run build in packages/cli (${path})`);
  }
  cachedGraph = JSON.parse(readFileSync(path, 'utf-8')) as CodeGraph;
  return cachedGraph;
}

/** The steps of a pipeline, and the text their lines are of. */
export interface StepFile {
  /** stepDigestOf() of the file. */
  digest: string;
  steps: StepRange[];
}

/** The pipelines of every source with the lines of their steps, by the name of the source and the path of the file: templates/steps.json. */
export type StepFiles = Record<string, Record<string, StepFile>>;

/** Whether a file runs the steps of an endpoint: its pipeline, or the page of a screen. The build lists each in steps.json, those without a step too. */
function runsSteps(file: string): boolean {
  return /(^|\/)(pipeline\.ts|endpoints\/[^/]+\/pages?\.tsx?)$/.test(file);
}

/**
 * What the steps of a pipeline are read from: its text, and the id and the
 * function of each step it imports from the files under steps/.
 */
export function stepDigestOf(file: string, files: ReadonlyMap<string, string>): string {
  const text = files.get(file) ?? '';
  const known = new Set(files.keys());
  const steps = parseImports(text).flatMap(({ specifier }) => {
    const path = resolveRelative(file, specifier, known);
    const meta = path === undefined || !/(^|\/)steps\/[^/]+$/.test(path) ? undefined : readStepMeta(files.get(path) ?? '');
    return meta === undefined ? [] : [[path, meta.id, meta.function]];
  });
  return createHash('sha256').update(JSON.stringify([text, steps])).digest('hex');
}

const cachedSteps = new Map<string, StepFiles>();

/**
 * The lines of the steps of each pipeline of a source, as the build found them
 * (packages/code-graph). files: the source files the lines are for, without
 * their note markers.
 *
 * @throws in the repository, when a pipeline or a step it runs changed after the last build, or came after it: the lines are those of the code before
 */
export function readStepRanges(source: string, files: ReadonlyMap<string, string>, packageRoot = PACKAGE_ROOT): Map<string, StepRange[]> {
  const path = join(packageRoot, 'templates', STEPS_FILE);
  let sources = cachedSteps.get(path);
  if (sources === undefined) {
    if (!existsSync(path)) throw new Error(`The steps of the pipelines are missing: run pnpm run build in packages/cli (${path})`);
    sources = JSON.parse(readFileSync(path, 'utf-8')) as StepFiles;
    cachedSteps.set(path, sources);
  }
  const ranges = new Map<string, StepRange[]>();
  const read = sources[source] ?? {};
  for (const file of new Set([...Object.keys(read), ...[...files.keys()].filter(runsSteps)])) {
    const found = read[file];
    if (found === undefined || stepDigestOf(file, files) !== found.digest) {
      throw new Error(`${file} of ${source} changed after the steps of the pipelines were read: run pnpm run build in packages/cli`);
    }
    ranges.set(file, found.steps);
  }
  return ranges;
}
