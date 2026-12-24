/**
 * The source files the generator extracts from, as extract.json describes
 * them.
 *
 * In the repository the CLI reads them straight from apps/ (so a change to an
 * app is generated without a rebuild). The published package has no apps/: it
 * carries the copy `pnpm run build` makes in templates/ (collect.ts), with the
 * catalog of the steps baked into templates/<source>/<root>.catalog.json.
 * core sits in the Hono source (apps/hono/src/oidc-provider/core/), so it is
 * read with that source: from apps/ in the repository, from templates/hono/ in
 * the published package.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, posix, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CommentIndex, languageOf, parseComments, type CommentFile, type Language } from './comments.js';
import { analyzeFunctions, type FunctionCatalog, type FunctionProject, type FunctionRoot } from './functions.js';
import { buildSourceCatalog, type SourceCatalog } from './meta.js';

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
  /** The packages whose functions the function catalog reads (see functions.ts). */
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
 * The file (`root:module`) the ids of the comments file name a file of a
 * source by: the library that holds it (core, inside the Hono source), else
 * the source.
 */
export function commentFileOf(name: string, path: string, definition: ExtractionDefinition): string {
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
  const files = [commentFileOf(name, path, definition)];
  const twin = twinOf(name, path, definition);
  if (twin !== undefined) files.push(commentFileOf(twin.source, twin.path, definition));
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

/** The comments of every root of the function catalog (the libraries and the sources): root → path of the source file under the root → its comments. */
export function readRootComments(definition: ExtractionDefinition, packageRoot = PACKAGE_ROOT): Map<string, Map<string, CommentFile>> {
  const index = readCommentIndex(definition, packageRoot);
  const roots = new Map<string, Map<string, CommentFile>>();
  for (const name of Object.keys(definition.libraries ?? {})) roots.set(name, readLibraryComments(name, definition, packageRoot, index));
  for (const name of Object.keys(definition.sources)) roots.set(name, readSourceComments(name, definition, packageRoot, undefined, index));
  return roots;
}

// ---------------------------------------------------------------------------
// The function catalog (functions.ts)

/** A library whose functions the catalog reads (extract.json `libraries`). */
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

/** The name of the baked function catalog under templates/. */
export const FUNCTION_CATALOG_FILE = 'functions.catalog.json';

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
 * The roots of the function catalog: every library and every source of
 * extract.json, each with its directory, so an import resolves in the root
 * whose directory holds its target and a source leaves the files of a library
 * inside it (core) to that library. Undefined outside the repository (the
 * published package has no library sources; it carries the baked catalog
 * instead).
 */
export function readFunctionRoots(definition: ExtractionDefinition, packageRoot = PACKAGE_ROOT): FunctionRoot[] | undefined {
  const roots: FunctionRoot[] = [];
  const index = readCommentIndex(definition, packageRoot);
  for (const [name, library] of Object.entries(definition.libraries ?? {})) {
    const files = readLibraryFiles(name, definition, packageRoot);
    if (files === undefined) return undefined;
    roots.push({ name, ...(library.package === undefined ? {} : { specifier: library.package }), directory: posix.normalize(library.directory), files, comments: readLibraryComments(name, definition, packageRoot, index) });
  }
  for (const name of Object.keys(definition.sources)) {
    const source = definition.sources[name] as SourceDefinition;
    if (!existsSync(join(packageRoot, source.directory))) return undefined;
    const files = readSourceFiles(name, definition, packageRoot);
    roots.push({ name, directory: posix.normalize(source.directory), files, comments: readSourceComments(name, definition, packageRoot, files.keys(), index) });
  }
  return roots;
}

let cachedProject: FunctionProject | undefined;

/**
 * The function project of the repository, or of the baked catalog in the
 * published package (which answers no span: that needs the sources).
 */
export function functionProject(packageRoot = PACKAGE_ROOT): FunctionProject {
  if (cachedProject !== undefined) return cachedProject;
  const definition = readExtractionDefinition(packageRoot);
  const roots = readFunctionRoots(definition, packageRoot);
  if (roots !== undefined) {
    cachedProject = analyzeFunctions(roots);
    return cachedProject;
  }
  const baked = join(packageRoot, 'templates', FUNCTION_CATALOG_FILE);
  if (!existsSync(baked)) {
    throw new Error(`The function catalog is missing: run pnpm run build in packages/cli (${baked})`);
  }
  const catalog = JSON.parse(readFileSync(baked, 'utf-8')) as FunctionCatalog;
  cachedProject = {
    catalog,
    spanOf: () => undefined,
  };
  return cachedProject;
}

/** The function catalog (see functionProject). */
export function readFunctionCatalog(packageRoot = PACKAGE_ROOT): FunctionCatalog {
  return functionProject(packageRoot).catalog;
}
