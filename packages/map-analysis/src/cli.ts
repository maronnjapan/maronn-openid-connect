/**
 * What the analysis takes from the built CLI (packages/cli/dist): the
 * description of every function, the flow of a generation with every feature
 * on, the features of the registry, the frameworks, how comments are joined,
 * how the comments file is read, and which characters of a source are code.
 * What the functions call it does not take: the analysis reads the calls of
 * the working tree itself (analyze.ts).
 *
 * The CLI publishes only its command line, so the modules are loaded by path
 * (as the map always did). Their shapes are the ones of model.ts.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { CommentsReader } from './comments.js';
import type { FunctionKind, MapCommand, MapFeature, OpFlow } from './model.js';
import type { ExtractionDefinition } from '@maronn-openid-connect/code-graph';

/** A function as its source describes it (FunctionDescription of packages/cli/src/extract/functions.ts). */
export interface CatalogCard {
  id: string;
  name: string;
  package: string;
  module: string;
  line: number;
  exported: boolean;
  kind: FunctionKind;
  summary: string;
  description?: string;
  spec?: string[];
  throws?: string[];
}

/** A file of a generated provider, with where it came from (packages/cli/src/generated-file.ts). */
export interface GeneratedFile {
  /** The path under the output directory. */
  path: string;
  content: string;
  /** The file of the apps it is made from (`hono:oidc-provider/config.ts`, `core:pkce.ts`); absent for one the CLI writes itself. */
  source?: string;
  /** The functions of the CLI that changed its content, in the order they ran, each with the content it was given. */
  changedBy?: ReadonlyArray<{ function: string; before: string }>;
}

export interface Cli {
  /** The root of the CLI package. */
  packageRoot: string;
  definition: ExtractionDefinition;
  catalog: Record<string, CatalogCard>;
  frameworks: string[];
  commands: MapCommand[];
  features: MapFeature[];
  /** The flow of each framework with every feature on, its endpoints and steps naming their modules; the calls of the steps are empty (build.ts fills them from the trees). */
  flows: Record<string, Omit<OpFlow, 'endpoints'> & { endpoints: Array<Omit<OpFlow['endpoints'][number], 'root'>> }>;
  /** Feature key (refreshToken) → id (refresh-token). */
  featureIds: Record<string, string>;
  joinLines(lines: readonly string[]): string;
  joinLinesFlat(lines: readonly string[]): string;
  /** How the comments file is read, in the language of the build, and its notes put in place of their markers (packages/cli/src/extract/comments.ts). */
  comments: CommentsReader;
  /** The files `maronn-oidc generate <framework>` writes without a flag: the features on by default. */
  generate(framework: string): GeneratedFile[];
  /** The functions of a file as their JSDoc describes them, by id (packages/cli/src/extract/functions.ts). */
  describeFile(root: string, module: string, text: string): Record<string, CatalogCard>;
  /** The specification references a text names, each once, normalized as the catalog writes them (`RFC 6749 §5.2`). */
  specReferencesOf(text: string): string[];
  /** The same owner-block boundaries the generator removes when a feature is off. */
  parseOwnerBlocks(text: string): Array<{ feature: string | undefined; startLine: number; endLine: number }>;
  /**
   * Which characters of a source are code (1) and which are in a comment, a
   * string, a regular expression or the text of a template (0), as the
   * catalog reads them: the tokenizer of the CLI (extract/tokens.ts), and for
   * a source it cannot read the strings and comments only (extract/meta.ts
   * codeOf), as codeMask of extract/functions.ts does.
   */
  codeMaskOf(source: string): Uint8Array;
  /**
   * A source with the characters of its comments blanked and its line breaks
   * kept (extract/comments.ts); a source the tokenizer cannot read comes back
   * as it is.
   */
  withoutComments(source: string): string;
}

/** Load the built CLI; throws when it is not built. */
export async function loadCli(cliDist: string): Promise<Cli> {
  if (!existsSync(join(cliDist, 'index.js'))) {
    throw new Error(`packages/cli is not built (${cliDist}): run pnpm --filter @maronn-openid-connect/cli build first`);
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const load = async (file: string): Promise<any> => import(pathToFileURL(join(cliDist, file)).href);
  const { buildOpFlow } = await load('flow/build.js');
  const { annotateFlowModules } = await load('flow/modules.js');
  const { MAP_COMMANDS, mapFeatures } = await load('explain/map.js');
  const { PACKAGE_ROOT, readExtractionDefinition, readFunctionRoots } = await load('extract/templates.js');
  const { describeFunctions, specReferencesOf } = await load('extract/functions.js');
  const { joinLines, joinLinesFlat } = await load('extract/prose.js');
  const { CommentIndex, languageOf, noteMarkersOf, parseComments, withNotes, withoutComments } = await load('extract/comments.js');
  const language = languageOf() as string;
  const { parseOwnerBlocks } = await load('extract/source.js');
  const { codeMaskOf } = await load('extract/tokens.js');
  const { codeOf } = await load('extract/meta.js');
  const { FEATURE_CONFIG_KEYS, FEATURE_REGISTRY, featureKeyOf } = await load('registry.js');
  const { generate, getAvailableFrameworks } = await load('generator.js');
  const features = Object.fromEntries((FEATURE_CONFIG_KEYS as string[]).map((key) => [key, true]));
  const definition = readExtractionDefinition() as ExtractionDefinition;
  const roots = readFunctionRoots(definition);
  if (roots === undefined) throw new Error(`The sources extract.json names are missing beside ${PACKAGE_ROOT as string}`);
  const catalog = describeFunctions(roots) as Record<string, CatalogCard>;
  const graph = { functions: Object.fromEntries(Object.values(catalog).map((card) => [card.id, { ...card, calls: [], calledBy: [] }])) };
  const frameworks = getAvailableFrameworks() as string[];
  const flows: Cli['flows'] = {};
  for (const framework of frameworks) flows[framework] = annotateFlowModules(buildOpFlow({ features, framework, graph }), framework);
  const [first] = Object.values(flows);
  const featureIds: Record<string, string> = {};
  for (const entry of FEATURE_REGISTRY as Array<{ id: string }>) featureIds[featureKeyOf(entry.id) as string] = entry.id;
  return {
    packageRoot: PACKAGE_ROOT as string,
    definition,
    catalog,
    frameworks,
    commands: [...MAP_COMMANDS] as MapCommand[],
    features: first === undefined ? [] : (mapFeatures(first) as MapFeature[]),
    flows,
    featureIds,
    joinLines,
    joinLinesFlat,
    comments: {
      language,
      indexOf: (text: string) => new CommentIndex(parseComments(text), language),
      withNotes,
      noteIdsOf: (source: string) => (noteMarkersOf(source) as Array<{ id: string }>).map((marker) => marker.id),
    },
    generate: (framework: string) => generate({ framework, outputDir: '' }).files as GeneratedFile[],
    describeFile: (root: string, module: string, text: string) => describeFunctions([{ name: root, files: new Map([[module, text]]) }]) as Record<string, CatalogCard>,
    specReferencesOf,
    parseOwnerBlocks,
    codeMaskOf(source: string): Uint8Array {
      try {
        return codeMaskOf(source) as Uint8Array;
      } catch {
        const mask = new Uint8Array(source.length);
        for (const { index } of codeOf(source, 0) as Iterable<{ index: number }>) mask[index] = 1;
        return mask;
      }
    },
    withoutComments(source: string): string {
      try {
        return withoutComments(source) as string;
      } catch {
        return source;
      }
    },
  };
}
