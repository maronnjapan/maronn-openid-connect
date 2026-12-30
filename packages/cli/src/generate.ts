/**
 * Generate the provider by extracting it from the app of the framework
 * (extract.json): the base, the directories of the enabled features and one
 * db kind, with the owner blocks of the disabled features removed from the
 * pipelines.
 *
 * 1. Resolve the features (registry.ts) and the db kind.
 * 2. Select the files: every file of the base, the files of the enabled
 *    features, and the files of one db kind (memory without --db) moved up
 *    into the db directory, whose index.ts is the one of that kind. A
 *    feature owns features/<id>/** in the hono layout, and its route group
 *    (<id>)/** and _oidc-provider/features/<id>/** in the Next.js layout.
 * 3. Render the feature list (features/enabled.ts;
 *    _oidc-provider/features/enabled.ts) with the lines of the enabled
 *    features, and the custom scopes of scopes.ts. The manifest is written by
 *    the caller.
 * 4. Remove the owner blocks of the disabled features and their imports from
 *    the pipelines (pipeline.ts). A value such a block defined that later code
 *    still reads becomes `const <name> = undefined;` (from the produces of its
 *    step: the step meta of the catalog), and a value nothing reads any more
 *    loses its binding. The endpoint.ts files lose the steps of the disabled
 *    features (and the steps a flow document leaves out) with the edges to and
 *    from them, and list the steps in the order of the flow document.
 * 5. Move the relative imports to the output layout: with the .js extension,
 *    or without one in the Next.js layout.
 *
 * 6. Write step-values.ts and steps.config.ts, in which the user places functions
 *    after the steps and adds routes, and the calls of what they placed
 *    (steps/steps.ts).
 *
 * What the provider does is the same code on every framework. The one file
 * that knows the framework (hono.ts, express.ts, fastify.ts, nextjs.ts) comes
 * with the root, or from extract.json `files`, which leaves the one of the
 * other framework out (`omit`).
 *
 * core is part of the Hono source (oidc-provider/core/), so the Hono layout
 * generates it with the rest of the root (core/). The Next.js app re-exports
 * it from app/_oidc-provider/core/index.ts; before the steps above, the files
 * of core take the place of that file (extract.json frameworks.nextjs
 * `libraries`), so the output holds them in _oidc-provider/core/.
 */
import { posix } from 'node:path';
import type { DbKind } from './db.js';
import { withContent, type GeneratedFile } from './generated-file.js';
import { enabledFeatureIds, type OidcFeatureConfig } from './registry.js';
import { checkStepsConfig, EMPTY_STEPS_CONFIG, readStepsConfig, STEPS_CONFIG_FILENAME, type StepChanges } from './steps/config.js';
import {
  addRoutes,
  finishCalls,
  insertCalls,
  pathsOf,
  positionsOf,
  renderStepsConfig,
  renderStepValues,
  stepLayoutOf,
  type StepEndpoint,
} from './steps/steps.js';
import { STEP_VALUES, type StepValue } from './steps/values.js';
import { withoutNoteMarkers } from './extract/comments.js';
import { evaluateLiteral, literalArgumentOf, type EndpointMeta, type SourceCatalog } from './extract/meta.js';
import {
  identifiersIn,
  mapSpecifiers,
  maskLiterals,
  parseImports,
  parseOwnerBlocks,
  type OwnerBlock,
  relativeSpecifier,
  removeImports,
  removeOwnerBlocks,
  resolveRelative,
} from './extract/source.js';
import {
  fileIdOf,
  readExtractionDefinition,
  readSourceCatalog,
  readSourceFiles,
  readSourceLibraryFiles,
  type ExtractionDefinition,
  type FrameworkDefinition,
} from './extract/templates.js';

export interface ExtractOptions {
  framework: string;
  features: OidcFeatureConfig;
  scopes?: readonly string[];
  db?: DbKind;
  /**
   * `--flow`: the step ids each rearranged endpoint keeps, in order. An
   * endpoint that is absent keeps the steps of the app, in its order.
   */
  steps?: Readonly<Record<string, readonly string[]>>;
  /** The steps.config.ts the user edited: it is kept, and what it holds is wired in. Without it, an empty one is written. */
  stepsConfig?: string;
  /** For tests: the values the functions of steps.config.ts can take, instead of steps/values.ts. */
  stepValues?: Readonly<Record<string, readonly StepValue[]>>;
  /** For tests: an extraction definition and source files instead of the package's own. */
  definition?: ExtractionDefinition;
  sourceFiles?: ReadonlyMap<string, string>;
  /** For tests: the files of the libraries a framework takes from another source (core), by name, instead of the package's own. */
  libraryFiles?: ReadonlyMap<string, ReadonlyMap<string, string>>;
}

/** The frameworks extract.json describes. */
export function extractableFrameworks(definition = readExtractionDefinition()): string[] {
  return Object.keys(definition.frameworks);
}

type Layout = FrameworkDefinition['layout'];
type Owner = { kind: 'base' } | { kind: 'feature' | 'db'; id: string };

/**
 * The owner of a path under the extraction root. In the Next.js layout a
 * route group (<id>) and _oidc-provider/features/<id>/ belong to the feature,
 * and _oidc-provider/db/<kind>/ to the db kind.
 */
function ownerOf(path: string, layout: Layout): Owner {
  const segments = path.split('/');
  if (layout === 'nextjs') {
    const group = segments.find((segment) => /^\([a-z0-9-]+\)$/.test(segment));
    if (group !== undefined) return { kind: 'feature', id: group.slice(1, -1) };
    return segments[0] === '_oidc-provider' ? ownerWithin(segments.slice(1)) : { kind: 'base' };
  }
  return ownerWithin(segments);
}

function ownerWithin(segments: readonly string[]): Owner {
  if (segments[0] === 'features' && segments.length > 2) return { kind: 'feature', id: segments[1] ?? '' };
  if (segments[0] === 'db' && segments.length > 2) return { kind: 'db', id: segments[1] ?? '' };
  return { kind: 'base' };
}

/** Whether a path under the extraction root can hold the owner blocks of an endpoint: its pipeline.ts, or the page of a screen without one. */
function holdsBlocks(rootPath: string): boolean {
  return /(^|\/)pipeline\.ts$/.test(rootPath) || isPage(rootPath);
}

/** Whether a path under the extraction root is the page of a screen: page.ts(x), or, in the Next.js layout, pages.ts(x). */
function isPage(rootPath: string): boolean {
  return /(^|\/)endpoints\/[^/]+\/pages?\.tsx?$/.test(rootPath);
}

/** Where the files the generator renders or moves sit in a layout. */
function layoutPaths(layout: Layout): { featureList: string; scopes: string; db: string } {
  return layout === 'nextjs'
    ? { featureList: '_oidc-provider/features/enabled.ts', scopes: '_oidc-provider/scopes.ts', db: '_oidc-provider/db' }
    : { featureList: 'features/enabled.ts', scopes: 'scopes.ts', db: 'db' };
}

/**
 * The relative specifier from one output file to another, in the style of the
 * layout: with the .js extension, or, in the Next.js layout, without an
 * extension and with a directory for its index.ts (unless the source named
 * the index).
 */
function outputSpecifier(fromOutput: string, toOutput: string, specifier: string, layout: Layout): string {
  if (layout === 'nextjs') {
    const directory = /\/index\.tsx?$/.test(toOutput) && !/\/index(\.[jt]sx?)?$/.test(specifier);
    return relativeSpecifier(fromOutput, toOutput, { extensionless: true, directory });
  }
  return relativeSpecifier(fromOutput, toOutput);
}

/**
 * The files of a framework's source, with the libraries it takes from another
 * source (extract.json `libraries` of the framework: core for Next.js) in
 * their directories under the root, in place of the files the source has
 * there (apps/nextjs re-exports the core of apps/hono from
 * app/_oidc-provider/core/index.ts).
 */
function withLibraries(
  framework: FrameworkDefinition,
  sourceFiles: ReadonlyMap<string, string>,
  definition: ExtractionDefinition,
  libraryFiles: ReadonlyMap<string, ReadonlyMap<string, string>> | undefined,
): ReadonlyMap<string, string> {
  const libraries = Object.entries(framework.libraries ?? {});
  if (libraries.length === 0) return sourceFiles;
  const files = new Map(sourceFiles);
  for (const [name, directory] of libraries) {
    const prefix = `${framework.root}/${directory}/`;
    for (const path of [...files.keys()]) if (path.startsWith(prefix)) files.delete(path);
    for (const [path, content] of libraryFiles?.get(name) ?? readSourceLibraryFiles(name, definition)) {
      files.set(`${prefix}${path}`, content);
    }
  }
  return files;
}

export interface GeneratedProvider {
  files: GeneratedFile[];
  /** The endpoints a function can be placed in, with their positions. */
  stepEndpoints: StepEndpoint[];
  /** The lines of options.stepsConfig that no longer match the steps. */
  stepChanges: StepChanges;
}

/** Generate the files of a provider. Paths are relative to the output directory. */
export function extractProvider(options: ExtractOptions): GeneratedFile[] {
  return generateProvider(options).files;
}

/** Generate the files of a provider, and describe where steps.config.ts can place functions. */
export function generateProvider(options: ExtractOptions): GeneratedProvider {
  const definition = options.definition ?? readExtractionDefinition();
  const framework = definition.frameworks[options.framework];
  if (!framework) {
    throw new Error(
      `Unknown framework: "${options.framework}". Available frameworks: ${Object.keys(definition.frameworks).join(', ')}`,
    );
  }
  // The generated code has no comments file to name: the note markers of the sources go (extract/comments.ts).
  const sourceFiles = new Map(
    [...withLibraries(framework, options.sourceFiles ?? readSourceFiles(framework.source, definition), definition, options.libraryFiles)].map(([path, content]) => [path, withoutNoteMarkers(content)]),
  );
  const catalog: SourceCatalog = readSourceCatalog(framework.source, framework.root, sourceFiles, definition);
  const enabled = new Set(enabledFeatureIds(options.features));
  const dbKind = options.db ?? 'memory';
  const paths = layoutPaths(framework.layout);

  // Source path (under the source directory) → output path.
  const placement = selectFiles(framework, sourceFiles, enabled, dbKind);
  const known = new Set(sourceFiles.keys());
  const files: GeneratedFile[] = [];

  const stepLayout = stepLayoutOf(framework.layout);
  const stepsConfig = options.stepsConfig === undefined ? EMPTY_STEPS_CONFIG : readStepsConfig(options.stepsConfig);
  const stepValues = options.stepValues ?? STEP_VALUES;
  const stepEndpoints = new Map<string, StepEndpoint>();
  const withCalls = (source: string, endpoint: EndpointMeta, rootPath: string): string => {
    const { id, path, order, layer } = endpoint;
    const positions = positionsOf(source, catalog.steps.filter((step) => step.endpoint === id), stepValues[id] ?? []);
    // The page beside a pipeline has no block.
    if (positions.length === 0) return source;
    stepEndpoints.set(id, { id, path, order, positions });
    const returns = isPage(rootPath) ? 'page' : layer === 'browser' ? 'outcome' : 'response';
    return insertCalls(source, { path, positions }, returns, (step) => (stepsConfig.paths[path]?.[step] ?? 0) > 0);
  };

  for (const [sourcePath, outputPath] of placement) {
    const rootPath = sourcePath.startsWith(`${framework.root}/`) ? sourcePath.slice(framework.root.length + 1) : undefined;
    let file: GeneratedFile = {
      path: outputPath,
      content: sourceFiles.get(sourcePath) ?? '',
      ...(rootPath === `${paths.db}/${dbKind}/instance.ts` ? { userOwned: true } : {}),
      source: sourceFileIdOf(framework, sourcePath, definition),
    };
    // Every change goes through here, so the file names the functions that made it.
    const change = (by: string, transform: (content: string) => string) => {
      file = withContent(file, by, transform(file.content));
    };

    if (rootPath === paths.featureList) change('cli:generate.ts#renderEnabledFeatures', (content) => renderEnabledFeatures(content, enabled));
    if (rootPath === paths.scopes) change('cli:generate.ts#renderCustomScopes', (content) => renderCustomScopes(content, options.scopes ?? []));
    if (rootPath !== undefined && /(^|\/)endpoint\.ts$/.test(rootPath)) {
      change('cli:generate.ts#endpointForOutput', (content) => endpointForOutput(content, rootPath, catalog, enabled, options.steps));
    }
    if (rootPath !== undefined && holdsBlocks(rootPath)) {
      change('cli:generate.ts#transformPipeline', (content) =>
        transformPipeline(content, rootPath, enabled, catalog, keptStepsOf(rootPath, catalog, options.steps), withCalls),
      );
    }
    if (rootPath !== undefined) {
      // A page or a handler that calls the functions of a pipeline stops passing what they no longer take.
      for (const pipelineRoot of importedPipelines(sourcePath, file.content, framework.root, known)) {
        const pipelineSource = sourceFiles.get(`${framework.root}/${pipelineRoot}`) ?? '';
        const pipeline = transformPipeline(pipelineSource, pipelineRoot, enabled, catalog, keptStepsOf(pipelineRoot, catalog, options.steps), withCalls);
        const dropped = droppedParameters(pipelineSource, pipeline);
        if (dropped.size > 0) change('cli:generate.ts#dropArguments', (content) => dropUnusedImports(dropArguments(content, dropped)));
      }
    }
    change('cli:extract/source.ts#removeImports', (content) =>
      removeImports(content, (declaration) => {
        const target = resolveRelative(sourcePath, declaration.specifier, known);
        return target !== undefined && isDisabledFeatureFile(target, framework, enabled);
      }),
    );
    change('cli:extract/source.ts#mapSpecifiers', (content) =>
      mapSpecifiers(content, (specifier) => {
        const target = resolveRelative(sourcePath, specifier, known);
        if (target === undefined) {
          if (specifier.startsWith('.')) {
            throw new Error(`${sourcePath} imports ${specifier}, which is not part of the source`);
          }
          return undefined;
        }
        // The app's db/index.ts re-exports one kind; the output's is that kind's own.
        const placed =
          target === `${framework.root}/${paths.db}/index.ts` ? `${framework.root}/${paths.db}/${dbKind}/index.ts` : target;
        const targetOutput = placement.get(placed);
        if (targetOutput === undefined) {
          throw new Error(`${sourcePath} imports ${specifier}, which this generation leaves out`);
        }
        return outputSpecifier(outputPath, targetOutput, specifier, framework.layout);
      }),
    );
    files.push(file);
  }

  const endpoints = [...stepEndpoints.values()].sort((a, b) => a.order - b.order);
  const generated = dropUnreachableSteps(files, options.steps ?? {}, catalog).map((file) => finishCalls(file, stepLayout));
  const providerPaths = new Set([...catalog.endpoints.map((endpoint) => endpoint.path), ...pathsOf(generated, stepLayout)]);
  const stepChanges = options.stepsConfig === undefined ? { missing: [], gone: [] } : checkStepsConfig(stepsConfig, endpoints, providerPaths);
  // A source without a step (the tiny apps of the tests) has nowhere to place a function.
  if (endpoints.length === 0) return { files: generated.sort((a, b) => a.path.localeCompare(b.path)), stepEndpoints: endpoints, stepChanges };
  const all: GeneratedFile[] = [
    ...addRoutes(generated, stepsConfig.routes, stepLayout),
    withContent({ path: `${stepLayout.base}step-values.ts`, content: '' }, 'cli:steps/steps.ts#renderStepValues', renderStepValues(endpoints, stepLayout)),
    options.stepsConfig === undefined
      ? withContent({ path: `${stepLayout.base}${STEPS_CONFIG_FILENAME}`, content: '' }, 'cli:steps/steps.ts#renderStepsConfig', renderStepsConfig(endpoints, stepLayout))
      : { path: `${stepLayout.base}${STEPS_CONFIG_FILENAME}`, content: options.stepsConfig, userOwned: true },
  ];
  return { files: all.sort((a, b) => a.path.localeCompare(b.path)), stepEndpoints: endpoints, stepChanges };
}

/** The file of the apps a source path names, by its id in the code graph: that of the library for a file withLibraries() put in place (core). */
function sourceFileIdOf(framework: FrameworkDefinition, sourcePath: string, definition: ExtractionDefinition): string {
  for (const [library, directory] of Object.entries(framework.libraries ?? {})) {
    const prefix = `${framework.root}/${directory}/`;
    if (sourcePath.startsWith(prefix)) return `${library}:${sourcePath.slice(prefix.length)}`;
  }
  return fileIdOf(framework.source, sourcePath, definition);
}

/** The step ids a flow document keeps for the endpoint of a file of blocks, in order; undefined without a rearrangement. */
function keptStepsOf(
  rootPath: string,
  catalog: SourceCatalog,
  steps: Readonly<Record<string, readonly string[]>> | undefined,
): readonly string[] | undefined {
  const endpoint = endpointOfPipeline(rootPath, catalog);
  return endpoint === undefined ? undefined : steps?.[endpoint.id];
}

/**
 * The pipeline.ts files a module imports, by path under the extraction root:
 * those of a page that calls the functions of the pipeline beside it.
 */
function importedPipelines(sourcePath: string, source: string, root: string, known: ReadonlySet<string>): string[] {
  const prefix = `${root}/`;
  return parseImports(source)
    .map((declaration) => resolveRelative(sourcePath, declaration.specifier, known))
    .filter((target): target is string => target !== undefined && target.startsWith(prefix) && /(^|\/)pipeline\.ts$/.test(target))
    .map((target) => target.slice(prefix.length));
}

/**
 * The step files a flow document left out, when no other file imports them
 * any more (a step another block still calls stays).
 */
function dropUnreachableSteps(
  files: GeneratedFile[],
  steps: Readonly<Record<string, readonly string[]>>,
  catalog: SourceCatalog,
): GeneratedFile[] {
  const leftOut = new Set(
    catalog.steps
      .filter((meta) => steps[meta.endpoint] !== undefined && !steps[meta.endpoint]!.includes(meta.id))
      // A step file keeps its path in the output (only db/ moves).
      .map((meta) => meta.file),
  );
  if (leftOut.size === 0) return files;
  const outputs = new Set(files.map((file) => file.path));
  const imported = new Set<string>();
  for (const file of files) {
    for (const declaration of parseImports(file.content)) {
      const target = resolveRelative(file.path, declaration.specifier, outputs);
      if (target !== undefined) imported.add(target);
    }
  }
  return files.filter((file) => !leftOut.has(file.path) || imported.has(file.path));
}

function isDisabledFeatureFile(sourcePath: string, framework: FrameworkDefinition, enabled: ReadonlySet<string>): boolean {
  if (!sourcePath.startsWith(`${framework.root}/`)) return false;
  const owner = ownerOf(sourcePath.slice(framework.root.length + 1), framework.layout);
  return owner.kind === 'feature' && !enabled.has(owner.id);
}

/**
 * Where a run writes a source file, by path under the output directory;
 * undefined for a file it leaves out.
 */
export function outputPathOf(
  framework: FrameworkDefinition,
  sourcePath: string,
  enabled: ReadonlySet<string>,
  dbKind: string,
): string | undefined {
  const placed = Object.entries(framework.files).find(([, path]) => path === sourcePath);
  if (placed !== undefined) return placed[0];
  if (!sourcePath.startsWith(`${framework.root}/`)) return undefined;
  const rootPath = sourcePath.slice(framework.root.length + 1);
  if (framework.omit?.includes(rootPath) === true || framework.files[rootPath] !== undefined) return undefined;
  const db = layoutPaths(framework.layout).db;
  const owner = ownerOf(rootPath, framework.layout);
  if (owner.kind === 'feature' && !enabled.has(owner.id)) return undefined;
  if (owner.kind === 'db') {
    if (owner.id !== dbKind) return undefined;
    // db/<kind>/x.ts → db/x.ts: the kind's index.ts is the db/index.ts of the output.
    return `${db}/${rootPath.slice(`${db}/${dbKind}/`.length)}`;
  }
  return rootPath === `${db}/index.ts` ? undefined : rootPath;
}

/** Which source files the run writes, and where. */
function selectFiles(
  framework: FrameworkDefinition,
  sourceFiles: ReadonlyMap<string, string>,
  enabled: ReadonlySet<string>,
  dbKind: string,
): Map<string, string> {
  for (const [outputPath, sourcePath] of Object.entries(framework.files)) {
    if (!sourceFiles.has(sourcePath)) {
      throw new Error(`extract.json places ${sourcePath} at ${outputPath}, but the source has no such file`);
    }
  }
  const placement = new Map<string, string>();
  for (const sourcePath of sourceFiles.keys()) {
    const outputPath = outputPathOf(framework, sourcePath, enabled, dbKind);
    if (outputPath !== undefined) placement.set(sourcePath, outputPath);
  }
  return placement;
}

/** One import line of the feature list: `./<id>/feature.js` (hono) or `./features/<id>/feature` (Next.js). */
const FEATURE_IMPORT = /^import \{ ([\w$]+) \} from '\.\/(?:features\/)?([a-z0-9-]+)\/feature(?:\.js)?';$/;

/** The feature list with the import and the entry of every disabled feature removed. */
export function renderEnabledFeatures(source: string, enabled: ReadonlySet<string>): string {
  const names = new Map<string, string>();
  for (const line of source.split('\n')) {
    const match = FEATURE_IMPORT.exec(line);
    if (match) names.set(match[1] ?? '', match[2] ?? '');
  }
  return source
    .split('\n')
    .filter((line) => {
      const imported = FEATURE_IMPORT.exec(line);
      if (imported) return enabled.has(imported[2] ?? '');
      const entry = /^ {2}([\w$]+),$/.exec(line);
      const id = entry ? names.get(entry[1] ?? '') : undefined;
      return id === undefined || enabled.has(id);
    })
    .join('\n');
}

const CUSTOM_SCOPES_LINE = /^export const CUSTOM_SCOPES: readonly string\[\] = \[\];$/m;

/** scopes.ts with the --scope values in CUSTOM_SCOPES. */
export function renderCustomScopes(source: string, scopes: readonly string[]): string {
  if (!CUSTOM_SCOPES_LINE.test(source)) {
    throw new Error('scopes.ts has no `export const CUSTOM_SCOPES: readonly string[] = [];` line to render');
  }
  const list = scopes.map((scope) => `'${scope}'`).join(', ');
  return source.replace(CUSTOM_SCOPES_LINE, `export const CUSTOM_SCOPES: readonly string[] = [${list}];`);
}

/**
 * A file of blocks (a pipeline.ts) without the owner blocks of the disabled
 * features and, with a flow document, without the steps it leaves out and in
 * the order it lists (keep: the step ids of the endpoint, in order). The values a removed block
 * defined (its step's produces) that the code left still reads become
 * `const <name> = undefined;`, unless the endpoint has them before its first
 * step (initial) or a remaining step defines them. Then the bindings, the
 * parameters of the block function (with the arguments its callers in the
 * file pass for them) and the imports nothing reads any more are dropped.
 */
export function transformPipeline(
  source: string,
  rootPath: string,
  enabled: ReadonlySet<string>,
  catalog: SourceCatalog,
  keep?: readonly string[],
  withCalls?: (source: string, endpoint: EndpointMeta, rootPath: string) => string,
): string {
  const endpoint = endpointOfPipeline(rootPath, catalog);
  const produces = new Map<string, readonly string[]>(
    catalog.steps.filter((meta) => meta.endpoint === endpoint?.id).map((meta) => [meta.id, meta.produces]),
  );
  const isRemoved = (block: OwnerBlock) =>
    (block.feature !== undefined && !enabled.has(block.feature)) || (keep !== undefined && !keep.includes(block.id));
  let result = removeBlocks(source, isRemoved, produces, new Set(endpoint?.initial ?? []));
  if (keep !== undefined) result = reorderOwnerBlocks(result, keep);
  // Before the bindings nothing reads are dropped: a function of steps.config.ts may be the only reader of one.
  if (withCalls !== undefined && endpoint !== undefined) result = withCalls(result, endpoint, rootPath);
  if (result === source) return source;
  return dropUnusedImports(dropUnusedParameters(dropUnusedBindings(result)));
}

/**
 * The endpoint.ts at rootPath as the output has it: without the steps of the
 * disabled features and the steps a flow document leaves out, and with its
 * steps in the order of the flow document.
 */
function endpointForOutput(
  source: string,
  rootPath: string,
  catalog: SourceCatalog,
  enabled: ReadonlySet<string>,
  flowSteps: Readonly<Record<string, readonly string[]>> | undefined,
): string {
  const endpoint = catalog.endpoints.find((candidate) => candidate.file === rootPath);
  if (endpoint === undefined) return source;
  const order = flowSteps?.[endpoint.id];
  const removed = new Set(
    endpoint.steps.filter((id) => {
      const step = catalog.steps.find((candidate) => candidate.endpoint === endpoint.id && candidate.id === id);
      const disabled = step?.feature !== undefined && !enabled.has(step.feature);
      return disabled || (order !== undefined && !order.includes(id));
    }),
  );
  const kept = withoutStepsOf(source, removed);
  return order === undefined ? kept : inStepOrder(kept, order);
}

/** An endpoint.ts with the lines of its `steps` list in the given order. */
function inStepOrder(source: string, order: readonly string[]): string {
  const lines = source.split('\n');
  const start = lines.findIndex((line) => /^\s*steps: \[\s*$/.test(line));
  if (start === -1) return source;
  const end = lines.findIndex((line, index) => index > start && /^\s*\],?\s*$/.test(line));
  const listed = lines.slice(start + 1, end);
  const rank = (line: string) => order.indexOf(/'([a-z0-9-]+)'/.exec(line)?.[1] ?? '');
  const sorted = [...listed].sort((a, b) => rank(a) - rank(b));
  return [...lines.slice(0, start + 1), ...sorted, ...lines.slice(end)].join('\n');
}

/**
 * An endpoint.ts without the given steps: their lines in
 * `steps` and the edges that start or end at them (one per line, as the apps
 * write them). A fork at a removed step spans lines and is refused. The
 * journeys name endpoints, not steps, and are kept.
 */
export function withoutStepsOf(source: string, removed: ReadonlySet<string>): string {
  if (removed.size === 0) return source;
  let inJourneys = false;
  const kept = source
    .split('\n')
    .filter((line) => {
      if (/^\s*journeys: \[/.test(line)) inJourneys = true;
      else if (inJourneys && /^\s*\],?\s*$/.test(line)) inJourneys = false;
      if (inJourneys) return true;
      const fork = /^\s*\{ at: '([a-z0-9-]+)'/.exec(line)?.[1];
      if (fork !== undefined && removed.has(fork)) {
        throw new Error(`endpoint.ts forks at step "${fork}" of a disabled feature; move the fork to a step of the base`);
      }
      const listed = /^\s*'([a-z0-9-]+)',\s*$/.exec(line)?.[1];
      if (listed !== undefined) return !removed.has(listed);
      const edgeSteps = [...line.matchAll(/\b(?:from|to|step): '([a-z0-9-]+)'/g)].map((match) => match[1] ?? '');
      return !(/^\s*\{/.test(line) && edgeSteps.some((id) => removed.has(id)));
    })
    .join('\n');
  const left = stepsNamedBy(kept).find((id) => removed.has(id));
  if (left !== undefined) {
    throw new Error(
      `endpoint.ts still names step "${left}" after removing it: write steps, edges and errorStep one entry per line`,
    );
  }
  return kept;
}

/** Every step an endpoint.ts names: its steps, its error step and the ends of its edges. */
function stepsNamedBy(source: string): string[] {
  const literal = literalArgumentOf(source, 'defineEndpoint');
  if (literal === undefined) return [];
  const meta = evaluateLiteral(literal) as {
    steps?: string[];
    errorStep?: string;
    edges?: {
      off?: string[];
      forks?: { at: string; branches: { step: string }[] }[];
      extra?: { from: string; to: string }[];
    };
  };
  return [
    ...(meta.steps ?? []),
    ...(meta.errorStep === undefined ? [] : [meta.errorStep]),
    ...(meta.edges?.off ?? []),
    ...(meta.edges?.forks ?? []).flatMap((fork) => [fork.at, ...fork.branches.map((branch) => branch.step)]),
    ...(meta.edges?.extra ?? []).flatMap((edge) => [edge.from, edge.to]),
  ];
}

/**
 * The source without the blocks isRemoved picks. The values a removed block
 * defined (produces of its step) that the code left still reads become
 * `const <name> = undefined;`, unless they are there before the first step
 * (initial), a remaining step defines them, or the code declares them itself.
 */
function removeBlocks(
  source: string,
  isRemoved: (block: OwnerBlock) => boolean,
  produces: ReadonlyMap<string, readonly string[]>,
  initial: ReadonlySet<string>,
): string {
  const blocks = parseOwnerBlocks(source);
  if (!blocks.some(isRemoved)) return source;
  const remaining = blocks.filter((block) => !isRemoved(block));
  const definedByRemaining = new Set(remaining.flatMap((block) => produces.get(block.id) ?? []));
  const kept = withoutImports(removeOwnerBlocks(source, isRemoved));
  const stillRead = identifiersIn(kept);
  return removeOwnerBlocks(source, isRemoved, (block) =>
    (produces.get(block.id) ?? []).filter(
      (name) => stillRead.has(name) && !initial.has(name) && !definedByRemaining.has(name) && !isDeclared(kept, name),
    ),
  );
}

/** Whether the code declares the name itself (a `let` before the blocks the removed one assigned). */
function isDeclared(code: string, name: string): boolean {
  return (
    new RegExp(`\\b(?:let|const|var)\\s+${name}\\b`).test(code) ||
    new RegExp(`\\b(?:let|const|var)\\s*\\{[^}]*\\b${name}\\b[^}]*\\}`).test(code)
  );
}

function withoutImports(source: string): string {
  return removeImports(source, () => true);
}

/**
 * Put the owner blocks in the order of `order`. The blocks of a pipeline sit
 * one after the other, so their run is cut into one chunk per block and the
 * chunks are put back in the new order, a blank line apart. A block whose id
 * order does not list keeps its place relative to the others.
 */
export function reorderOwnerBlocks(source: string, order: readonly string[]): string {
  const blocks = parseOwnerBlocks(source);
  if (blocks.length < 2) return source;
  const lines = source.split('\n');
  const first = blocks[0]!.startLine;
  const last = blocks[blocks.length - 1]!.endLine;
  const chunks = blocks.map((block, index) => {
    const end = index + 1 < blocks.length ? blocks[index + 1]!.startLine - 1 : block.endLine;
    const chunk = lines.slice(block.startLine, end + 1);
    while (chunk.length > 0 && chunk[chunk.length - 1]!.trim() === '') chunk.pop();
    return { id: block.id, chunk };
  });
  const rank = (id: string) => {
    const position = order.indexOf(id);
    return position === -1 ? Number.MAX_SAFE_INTEGER : position;
  };
  const sorted = chunks
    .map((chunk, index) => ({ ...chunk, index }))
    .sort((a, b) => rank(a.id) - rank(b.id) || a.index - b.index);
  if (sorted.every((chunk, index) => chunk.index === index)) return source;
  const region = sorted.flatMap((chunk, index) => (index === 0 ? chunk.chunk : ['', ...chunk.chunk]));
  lines.splice(first, last - first + 1, ...region);
  return lines.join('\n');
}

/**
 * Remove the imports whose bound names the module no longer reads, and from
 * an import that still binds a name the module reads, the names of its braces
 * it does not.
 */
export function dropUnusedImports(source: string): string {
  const read = identifiersIn(withoutImports(source));
  return removeImports(
    withoutUnreadImportNames(source, read),
    (declaration) => declaration.names.length > 0 && declaration.names.every((name) => !read.has(name)),
  );
}

/**
 * The module with the names the braces of its imports bind and nothing reads
 * taken out, for the imports that keep another name. An import all of whose
 * names are unread is left as it is (dropUnusedImports() removes it whole).
 */
function withoutUnreadImportNames(source: string, read: ReadonlySet<string>): string {
  let result = source;
  for (const declaration of parseImports(source).reverse()) {
    if (declaration.names.length === 0 || declaration.names.every((name) => !read.has(name))) continue;
    const text = source.slice(declaration.start, declaration.end);
    const braces = /\{([^}]*)\}/.exec(text);
    if (!braces) continue;
    const entries = (braces[1] ?? '').split(',').map((entry) => entry.trim()).filter(Boolean);
    const kept = entries.filter((entry) => read.has(importedLocalName(entry)));
    if (kept.length === entries.length) continue;
    const multiline = (braces[1] ?? '').includes('\n');
    const clause =
      kept.length === 0 ? '' : multiline ? `{\n${kept.map((entry) => `  ${entry},`).join('\n')}\n}` : `{ ${kept.join(', ')} }`;
    const before = text.slice(0, braces.index);
    const after = text.slice(braces.index + braces[0].length);
    // Without names in the braces, the default import before them stays alone: `import a, {} from` → `import a from`.
    const rewritten = kept.length === 0 ? before.replace(/,\s*$/, ' ') + after.replace(/^\s*/, '') : before + clause + after;
    result = result.slice(0, declaration.start) + rewritten + result.slice(declaration.end);
  }
  return result;
}

/** The local name an entry of the braces of an import binds (`type a`, `a as b`). */
function importedLocalName(entry: string): string {
  const withoutType = entry.replace(/^type\s+/, '');
  return /\s+as\s+([\w$]+)$/.exec(withoutType)?.[1] ?? withoutType;
}

function endpointOfPipeline(rootPath: string, catalog: SourceCatalog) {
  const endpointFile = posix.join(posix.dirname(rootPath), 'endpoint.ts');
  return catalog.endpoints.find((endpoint) => endpoint.file === endpointFile);
}

/**
 * Drop the bindings of the owner blocks that nothing reads (a removed block
 * was their only reader): `const name = expr;` becomes `expr;`, and a name of
 * `const { a, b } = expr;` leaves the pattern. Without this, a project built
 * with noUnusedLocals would reject the output.
 */
export function dropUnusedBindings(source: string): string {
  const lines = source.split('\n');
  for (const block of parseOwnerBlocks(source)) {
    for (let index = block.startLine + 1; index <= block.endLine; index += 1) {
      const line = lines[index] ?? '';
      const single = /^(\s*)const ([A-Za-z_$][\w$]*) =( ?)(.*)$/.exec(line);
      const pattern = /^(\s*)const \{ ([\w$, ]+) \} = (.*)$/.exec(line);
      if (single) {
        const [, indent, name, , rest] = single;
        if (isReadElsewhere(lines, index, name ?? '')) continue;
        lines[index] = `${indent}${rest ?? ''}`;
      } else if (pattern) {
        const [, indent, namesText, rest] = pattern;
        const names = (namesText ?? '').split(',').map((name) => name.trim()).filter(Boolean);
        if (names.some((name) => name.includes(':'))) continue;
        const kept = names.filter((name) => isReadElsewhere(lines, index, name));
        if (kept.length === names.length) continue;
        lines[index] = kept.length === 0 ? `${indent}${rest ?? ''}` : `${indent}const { ${kept.join(', ')} } = ${rest ?? ''}`;
      }
    }
  }
  return lines.join('\n');
}

function isReadElsewhere(lines: readonly string[], declarationLine: number, name: string): boolean {
  const others = lines.filter((_line, index) => index !== declarationLine).join('\n');
  return identifiersIn(others).has(name);
}

/** A bracketed list of a module: its offsets and its entries (parameters or arguments), split at the top level. */
interface BracketedList {
  /** Offset of the opening bracket. */
  open: number;
  /** Offset of the closing bracket. */
  close: number;
  entries: string[];
}

const OPENERS: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}' };

/** The offset of the bracket that closes the one at open, on code whose literals are masked; -1 when nothing closes it. */
function closingBracket(masked: string, open: number): number {
  const stack: string[] = [];
  for (let index = open; index < masked.length; index += 1) {
    const char = masked[index] as string;
    if (OPENERS[char] !== undefined) {
      stack.push(OPENERS[char] as string);
    } else if (char === stack[stack.length - 1]) {
      stack.pop();
      if (stack.length === 0) return index;
    }
  }
  return -1;
}

/**
 * The list between the parenthesis at open and the one that closes it, with
 * its entries split at the commas outside every bracket (the angle brackets
 * of a type too) and trimmed. A trailing comma adds no entry.
 */
function bracketedList(source: string, masked: string, open: number): BracketedList | undefined {
  const close = closingBracket(masked, open);
  if (close === -1) return undefined;
  const entries: string[] = [];
  let depth = 0;
  let start = open + 1;
  for (let index = open + 1; index < close; index += 1) {
    const char = masked[index] as string;
    // The > of an arrow (=>) closes no angle bracket.
    if ('([{<'.includes(char)) depth += 1;
    else if (')]}'.includes(char) || (char === '>' && masked[index - 1] !== '=')) depth -= 1;
    else if (char === ',' && depth === 0) {
      entries.push(source.slice(start, index).trim());
      start = index + 1;
    }
  }
  const last = source.slice(start, close).trim();
  if (last !== '') entries.push(last);
  return { open, close, entries };
}

/** The list written again with the entries to keep, on one line or one entry per line as it was. */
function renderList(source: string, list: BracketedList, keep: (index: number) => boolean): string {
  const kept = list.entries.filter((_entry, index) => keep(index));
  const inside = source.slice(list.open + 1, list.close);
  if (kept.length === 0) return '';
  if (!inside.includes('\n')) return kept.join(', ');
  const entryIndent = /\n([ \t]*)\S/.exec(inside)?.[1] ?? '';
  const closeIndent = /\n([ \t]*)$/.exec(inside)?.[1] ?? '';
  return `\n${kept.map((entry) => `${entryIndent}${entry},`).join('\n')}\n${closeIndent}`;
}

/** The name a parameter binds; undefined for a destructured one. */
function parameterName(parameter: string): string | undefined {
  return /^([A-Za-z_$][\w$]*)\s*(?:[?:=]|$)/.exec(parameter)?.[1];
}

/** A module-level function of a module: its name, its parameters and its body. */
interface FunctionDeclaration {
  name: string;
  parameters: BracketedList;
  /** Offsets of the braces of the body. */
  bodyOpen: number;
  bodyClose: number;
}

/** The module-level function declarations of a module (`function name(...) { ... }` at the start of a line). */
function functionDeclarations(source: string): FunctionDeclaration[] {
  const masked = maskLiterals(source);
  const declarations: FunctionDeclaration[] = [];
  for (const match of masked.matchAll(/^(?:export )?(?:async )?function ([A-Za-z_$][\w$]*)\(/gm)) {
    const parameters = bracketedList(source, masked, match.index + match[0].length - 1);
    if (!parameters) continue;
    const bodyOpen = bodyStart(masked, parameters.close + 1);
    const bodyClose = bodyOpen === -1 ? -1 : closingBracket(masked, bodyOpen);
    if (bodyClose === -1) continue;
    declarations.push({ name: match[1] as string, parameters, bodyOpen, bodyClose });
  }
  return declarations;
}

/**
 * The offset of the brace that opens the body of a function, from the end of
 * its parameters: the first one outside the brackets of the return type that
 * does not open a type literal (one that follows `:`, `|`, `&`, `<` or `,`).
 */
function bodyStart(masked: string, from: number): number {
  let depth = 0;
  for (let index = from; index < masked.length; index += 1) {
    const char = masked[index] as string;
    if (char === '{' && depth === 0) {
      const before = masked.slice(from, index).trimEnd();
      if (!/[:|&<,]$/.test(before)) return index;
      const close = closingBracket(masked, index);
      if (close === -1) return -1;
      index = close;
    } else if ('([<'.includes(char)) {
      depth += 1;
    } else if (')]'.includes(char) || (char === '>' && masked[index - 1] !== '=')) {
      depth -= 1;
    }
  }
  return -1;
}

/** The calls of a function in a module (not its declaration), in source order. */
function callsOf(source: string, name: string): BracketedList[] {
  const masked = maskLiterals(source);
  const calls: BracketedList[] = [];
  for (const match of masked.matchAll(new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}\\(`, 'g'))) {
    if (/function\s+$/.test(masked.slice(0, match.index))) continue;
    const call = bracketedList(source, masked, match.index + match[0].length - 1);
    if (call) calls.push(call);
  }
  return calls;
}

/**
 * Drop the parameters of the block function of a pipeline that nothing reads
 * (a removed owner block was their only reader), with the argument each call
 * in the module passes for them. A value the handler declared only to pass
 * it (`const responseHeaders: ResponseHeaders = {};`) and that is then read
 * once more, as the last argument of toResponse(), goes too. Only a function
 * whose body holds owner blocks is touched. Without this, a project built
 * with noUnusedParameters would reject the output.
 */
export function dropUnusedParameters(source: string): string {
  let result = source;
  for (const name of functionDeclarations(source).map((declaration) => declaration.name)) {
    const declaration = functionDeclarations(result).find((candidate) => candidate.name === name);
    if (!declaration) continue;
    const body = result.slice(declaration.bodyOpen, declaration.bodyClose + 1);
    if (!/^[ \t]*\/\/ \[[\w-]+\]/m.test(body)) continue;
    const read = identifiersIn(body);
    const unread = declaration.parameters.entries
      .map((parameter, index) => ({ name: parameterName(parameter), index }))
      .filter((parameter) => parameter.name !== undefined && !read.has(parameter.name))
      .map((parameter) => parameter.index);
    if (unread.length === 0) continue;
    const passed = callsOf(result, name).flatMap((call) => unread.map((index) => call.entries[index] ?? ''));
    result = dropArguments(result, new Map([[name, unread]]));
    const parameters = (functionDeclarations(result).find((candidate) => candidate.name === name) as FunctionDeclaration)
      .parameters;
    result =
      result.slice(0, parameters.open + 1) +
      renderList(result, parameters, (index) => !unread.includes(index)) +
      result.slice(parameters.close);
    for (const argument of new Set(passed)) result = withoutHandedOnValue(result, argument);
  }
  return result;
}

/**
 * The parameters a transformation took from the functions of a module: the
 * positions, in the parameters of before, of the names after no longer has.
 * A function without a dropped parameter is left out.
 */
export function droppedParameters(before: string, after: string): Map<string, number[]> {
  const dropped = new Map<string, number[]>();
  const remaining = new Map(functionDeclarations(after).map((declaration) => [declaration.name, declaration]));
  for (const declaration of functionDeclarations(before)) {
    const names = new Set((remaining.get(declaration.name)?.parameters.entries ?? []).map(parameterName));
    if (!remaining.has(declaration.name)) continue;
    const indices = declaration.parameters.entries
      .map((parameter, index) => ({ name: parameterName(parameter), index }))
      .filter((parameter) => parameter.name !== undefined && !names.has(parameter.name))
      .map((parameter) => parameter.index);
    if (indices.length > 0) dropped.set(declaration.name, indices);
  }
  return dropped;
}

/**
 * The module without the arguments its calls pass at the given positions of
 * the given functions (the parameters dropUnusedParameters() took from them).
 */
export function dropArguments(source: string, dropped: ReadonlyMap<string, readonly number[]>): string {
  let result = source;
  for (const [name, indices] of dropped) {
    for (const call of callsOf(result, name).reverse()) {
      result =
        result.slice(0, call.open + 1) + renderList(result, call, (index) => !indices.includes(index)) + result.slice(call.close);
    }
  }
  return result;
}

/**
 * The module without a value a handler declared empty only to hand it on,
 * when one read of it is left and that read is the last argument of
 * toResponse(): the declaration (`const name: Type = {};`) and that argument
 * go. Any other expression, or a name read elsewhere, stays. Where the module
 * as a whole does not fit (two handlers, each with a value of that name),
 * each module-level function is looked at on its own.
 */
function withoutHandedOnValue(source: string, name: string): string {
  if (!/^[A-Za-z_$][\w$]*$/.test(name)) return source;
  const whole = withoutHandedOnValueIn(source, name);
  if (whole !== source) return whole;
  let result = source;
  // From the last function up, so the offsets of the ones before it stay valid.
  for (const declaration of functionDeclarations(source).reverse()) {
    const body = result.slice(declaration.bodyOpen, declaration.bodyClose + 1);
    result = result.slice(0, declaration.bodyOpen) + withoutHandedOnValueIn(body, name) + result.slice(declaration.bodyClose + 1);
  }
  return result;
}

/** The code without the value of that name, when the code declares it empty and reads it once, to hand it on. */
function withoutHandedOnValueIn(code: string, name: string): string {
  const declaration = new RegExp(`^[ \\t]*const ${name}(?:: [^=\\n]+)? = \\{\\};\\r?\\n`, 'm').exec(code);
  if (!declaration) return code;
  const reads = maskLiterals(code).match(new RegExp(`(?<![\\w$.])${name}(?![\\w$])`, 'g')) ?? [];
  const handedOn = new RegExp(`(toResponse\\([^\\n]*),\\s*${name}\\)`).exec(code);
  if (reads.length !== 2 || !handedOn) return code;
  const withoutArgument = code.slice(0, handedOn.index) + (handedOn[1] as string) + ')' + code.slice(handedOn.index + handedOn[0].length);
  return withoutArgument.replace(declaration[0], '');
}
