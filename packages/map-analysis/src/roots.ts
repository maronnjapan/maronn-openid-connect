/**
 * The roots of the function catalog (packages/cli/extract.json) as the
 * analysis compiles them: the directory of each root in the repository, the
 * files of it the catalog reads, the tsconfig.json it compiles with, and how
 * the apps import the libraries.
 *
 * The apps import the libraries of packages/ by their package names, whose
 * `exports` point at the built `dist/`. The analysis compiles every root
 * with a tsconfig laid over its own (never written to disk) whose `paths`
 * send those names to the sources, so a call in apps/hono resolves to the
 * function in packages/experimental/src, with no build of the libraries.
 * core sits in apps/hono/src/oidc-provider/core and has no package: the apps
 * import it by relative paths, and it compiles with the tsconfig of apps/hono.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, posix, relative } from 'node:path';

/** The path of extract.json, from the root of the repository. */
export const EXTRACTION_PATH = 'packages/cli/extract.json';

/** Where a root sits: what tells which root a file is in (moduleOf). */
export interface RootPlace {
  /** The first part of every id of the root (core, experimental, google-login, hono, nextjs). */
  name: string;
  /** The directory of its files, from the root of the repository (apps/hono/src/oidc-provider/core, apps/hono/src). */
  directory: string;
  /** The entries of the directory a source takes (absent for a library: every file). */
  include?: string[];
  exclude: RegExp[];
  /** The directory of its comments files (comments.ts), from the root of the repository (apps/hono/comments); absent for a root without them. */
  comments?: string;
  /**
   * The directories of the root whose files another root holds too: a file
   * there without a comments file of its own takes the one of its twin
   * (`app/_oidc-provider` of nextjs is `oidc-provider` of hono).
   */
  twins?: Array<{ directory: string; root: string; path: string }>;
}

export interface AnalysisRoot extends RootPlace {
  /** The directory of the tsconfig.json the root is compiled with (packages/experimental, apps/hono). */
  project: string;
  /**
   * A library (core, experimental, google-login), whose code runs under the
   * endpoints of every source: the package name the apps import it by, and
   * its exports mapped to the sources (`./ciba` → `src/ciba/index.ts`).
   * core has no package (name absent, no exports): the apps import it by
   * relative paths.
   */
  library?: { name?: string; exports: Record<string, string> };
}

/** What extract.json says about the roots (packages/cli/src/extract/templates.ts). */
export interface ExtractionDefinition {
  sources: Record<string, { directory: string; include: string[]; exclude: string[]; comments?: string; twins?: Record<string, { source: string; path: string }> }>;
  libraries?: Record<string, { package?: string; directory: string; exclude: string[]; comments?: string }>;
  frameworks: Record<string, { source: string; root: string; layout: 'hono' | 'nextjs'; omit?: string[]; files: Record<string, string>; libraries?: Record<string, string> }>;
}

/**
 * The files of a revision readRoots reads, by their paths from the root of
 * the repository: the tsconfig.json of each root's project and the
 * package.json of each library's. The working tree by default; the map of a
 * pull request reads the roots its base had from git (changes.ts), whose
 * projects can be gone from the working tree (packages/core).
 */
export interface RootFiles {
  exists(path: string): boolean;
  read(path: string): string;
}

/** The files of the working tree. */
export function workingTreeFiles(repository: string): RootFiles {
  return { exists: (path) => existsSync(join(repository, path)), read: (path) => readFileSync(join(repository, path), 'utf8') };
}

/** The name of the tsconfig the analysis lays over a root's own (virtual: it is never written). */
export const OVERLAY_CONFIG = 'tsconfig.map-analysis.json';

/**
 * Whether a path of the repository is a test: a test or spec of Vitest or
 * Playwright (`*.test.ts`, `*.spec.ts`, `*.test.mjs`, ...) or a feature file
 * of Gherkin. The map reads none of them as frames; the diff of the tests
 * (packages/test-catalog) reads them.
 */
export function isTestPath(path: string): boolean {
  return /\.(test|spec)\.(c|m)?[jt]sx?$/.test(path) || path.endsWith('.feature');
}

/**
 * Whether a file of the repository is test support code, whose functions a
 * test calls as helpers (the test catalog's HelperRef): the code under tests/ (the
 * fixtures of the E2E specs, the step definitions and their support), in a
 * test-support/, __tests__/, __fixtures__/ or __mocks__/ directory, a
 * test-helpers, test-utils or fixture(s) module (extract.json leaves
 * test-helpers.ts out of the catalog), or a test file. The code a test of a
 * tool checks (the tool's own modules) and the code of the apps outside the
 * catalog are none of these: a test of them calls what it tests, not a helper.
 */
export function isTestSupportPath(path: string): boolean {
  if (path.includes('/node_modules/') || path.startsWith('node_modules/') || /\.d\.[cm]?ts$/.test(path)) return false;
  return path.startsWith('tests/') || /(^|\/)(test-support|__tests__|__fixtures__|__mocks__)\//.test(path) || /(^|\/)(test-helpers|test-utils|fixtures?)\.[cm]?[jt]sx?$/.test(path) || isTestPath(path);
}

/** The nearest directory at or above `directory` that holds a tsconfig.json, from the root of the repository. */
function projectOf(files: RootFiles, directory: string): string {
  let current = directory;
  for (;;) {
    if (files.exists(posix.join(current, 'tsconfig.json'))) return current;
    const parent = posix.dirname(current);
    if (parent === current || parent === '.') throw new Error(`No tsconfig.json at or above ${directory}`);
    current = parent;
  }
}

/** The exports of a library mapped to its sources: `./dist/ciba/index.d.ts` → `src/ciba/index.ts`, by the subpath (`.`, `./ciba`). */
function sourceExports(files: RootFiles, project: string): Record<string, string> {
  const manifest = JSON.parse(files.read(posix.join(project, 'package.json'))) as { exports?: Record<string, { types?: string } | string> };
  const exports: Record<string, string> = {};
  for (const [subpath, target] of Object.entries(manifest.exports ?? {})) {
    const types = typeof target === 'string' ? target : target.types;
    if (types === undefined) continue;
    exports[subpath] = types.replace(/^\.\/dist\//, 'src/').replace(/\.d\.ts$/, '.ts');
  }
  return exports;
}

/**
 * Where the roots of extract.json sit, read relative to the CLI package
 * (`cli`, from the root of the repository: packages/cli). The libraries come
 * first: core sits in the directory of the source hono, and a file of it is
 * core's.
 */
export function rootPlaces(definition: ExtractionDefinition, cli = posix.dirname(EXTRACTION_PATH)): RootPlace[] {
  const places: RootPlace[] = [];
  const commentsOf = (directory: string | undefined) => (directory === undefined ? {} : { comments: posix.normalize(posix.join(cli, directory)) });
  for (const [name, library] of Object.entries(definition.libraries ?? {})) {
    places.push({ name, directory: posix.normalize(posix.join(cli, library.directory)), exclude: library.exclude.map((pattern) => new RegExp(pattern)), ...commentsOf(library.comments) });
  }
  for (const [name, source] of Object.entries(definition.sources)) {
    const twins = Object.entries(source.twins ?? {}).map(([directory, twin]) => ({ directory, root: twin.source, path: twin.path }));
    places.push({
      name,
      directory: posix.normalize(posix.join(cli, source.directory)),
      include: source.include,
      exclude: source.exclude.map((pattern) => new RegExp(pattern)),
      ...commentsOf(source.comments),
      ...(twins.length === 0 ? {} : { twins }),
    });
  }
  return places;
}

/** The roots of extract.json (rootPlaces), with the project each compiles with and how the apps import each library. */
export function readRoots(repository: string, definition: ExtractionDefinition, cli = posix.dirname(EXTRACTION_PATH), files: RootFiles = workingTreeFiles(repository)): AnalysisRoot[] {
  return rootPlaces(definition, cli).map((place) => {
    const project = projectOf(files, place.directory);
    const library = definition.libraries?.[place.name];
    if (library === undefined) return { ...place, project };
    return { ...place, project, library: library.package === undefined ? { exports: {} } : { name: library.package, exports: sourceExports(files, project) } };
  });
}

/** The root and the module (the path under the root, as in an id) of a path of the repository; undefined for a file the catalog does not read. */
export function moduleOf(roots: readonly RootPlace[], path: string): { root: string; module: string } | undefined {
  if (!/\.tsx?$/.test(path) || /\.d\.ts$/.test(path)) return undefined;
  for (const root of roots) {
    if (!path.startsWith(`${root.directory}/`)) continue;
    const module = path.slice(root.directory.length + 1);
    if (root.include !== undefined && !root.include.some((entry) => module === entry || module.startsWith(`${entry}/`))) continue;
    if (root.exclude.some((pattern) => pattern.test(module))) continue;
    return { root: root.name, module };
  }
  return undefined;
}

/**
 * The directories of the files of the roots: the directory of each root,
 * narrowed to its entries when it takes only some.
 */
export function rootPaths(roots: readonly RootPlace[]): string[] {
  return [...new Set(roots.flatMap((root) => root.include?.map((entry) => posix.join(root.directory, entry)) ?? [root.directory]))];
}

/** The path in the repository of a module of a root. */
export function pathOf(roots: readonly RootPlace[], root: string, module: string): string {
  const entry = roots.find((candidate) => candidate.name === root);
  if (entry === undefined) throw new Error(`No root ${root}`);
  return posix.join(entry.directory, module);
}

/**
 * The tsconfig laid over the one of each project the roots compile with:
 * absolute path → text. It extends the project's own, sends the package
 * names of the libraries to their sources, and names the files of the roots
 * (`files`): an `include` glob skips a directory whose name starts with a dot
 * (`app/.well-known/`), and the catalog reads those too.
 */
export function overlayConfigs(repository: string, roots: readonly AnalysisRoot[], modules: ReadonlyMap<string, readonly string[]> = new Map()): Map<string, string> {
  const configs = new Map<string, string>();
  for (const project of new Set(roots.map((root) => root.project))) {
    const paths: Record<string, string[]> = {};
    for (const root of roots) {
      const name = root.library?.name;
      if (name === undefined) continue;
      for (const [subpath, source] of Object.entries(root.library?.exports ?? {})) {
        const specifier = subpath === '.' ? name : `${name}/${subpath.replace(/^\.\//, '')}`;
        const target = relative(join(repository, project), join(repository, root.project, source)).split('\\').join('/');
        paths[specifier] = [target.startsWith('.') ? target : `./${target}`];
      }
    }
    const files = roots
      .filter((root) => root.project === project)
      .flatMap((root) => (modules.get(root.name) ?? []).map((module) => relative(join(repository, project), join(repository, root.directory, module)).split('\\').join('/')));
    const config: Record<string, unknown> = { extends: './tsconfig.json', compilerOptions: { paths } };
    if (files.length > 0) config['files'] = files.map((file) => (file.startsWith('.') ? file : `./${file}`));
    configs.set(join(repository, project, OVERLAY_CONFIG), JSON.stringify(config));
  }
  return configs;
}

/** The absolute path of the overlay tsconfig of a root's project. */
export function overlayOf(repository: string, root: AnalysisRoot): string {
  return join(repository, root.project, OVERLAY_CONFIG);
}

