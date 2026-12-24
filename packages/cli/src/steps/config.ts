/**
 * Read steps.config.ts, the file in which the user places functions after the
 * steps and adds routes, and check it against the steps of a generation.
 */
import * as nodeModule from 'node:module';
import { parseImports, removeImports } from '../extract/source.js';
import { readWrittenSteps } from './literal.js';
import type { StepEndpoint } from './steps.js';

export const STEPS_CONFIG_FILENAME = 'steps.config.ts';

export interface ConfiguredRoute {
  path: string;
  methods: readonly ('GET' | 'POST')[];
}

/** What steps.config.ts holds: how many functions each position has, and the routes. */
export interface StepsConfig {
  /** Path of the endpoint → step id → the number of functions after that step. */
  paths: Readonly<Record<string, Readonly<Record<string, number>>>>;
  routes: readonly ConfiguredRoute[];
}

/** The lines of a kept steps.config.ts that no longer match the steps of the generation. */
export interface StepChanges {
  /** Steps the file does not list, with the step each one comes after. */
  missing: ReadonlyArray<{ path: string; id: string; after: string | undefined }>;
  /** Steps the file lists (without a function) that the generation does not have. */
  gone: ReadonlyArray<{ path: string; id: string }>;
}

export const EMPTY_STEPS_CONFIG: StepsConfig = { paths: {}, routes: [] };

const WRITE_DIRECTLY =
  'write the steps, their arrays and the routes directly in export default defineSteps({ ... }), without a spread or an imported list, and test a condition inside the function';

function fail(message: string): never {
  throw new Error(`${STEPS_CONFIG_FILENAME}: ${message}`);
}

/**
 * Stands for whatever the file imports: it can be called and read, so
 * `rateLimit({ max: 10 })` counts as a function, and nothing it names runs.
 */
function placeholder(): unknown {
  return new Proxy(function imported() {}, {
    apply: () => placeholder(),
    construct: () => placeholder() as object,
    get: (_target, key) => (key === Symbol.iterator ? fail(WRITE_DIRECTLY) : placeholder()),
  });
}

/** The JavaScript of a TypeScript module, without the warning of Node.js that the function is experimental. */
function withoutTypes(text: string): string {
  // Not a named import: a Node.js without it would fail to load the whole CLI.
  const strip = (nodeModule as { stripTypeScriptTypes?: (code: string) => string }).stripTypeScriptTypes;
  if (strip === undefined) fail('Node.js 22.13 or later is needed to read the file');
  const { emitWarning } = process;
  process.emitWarning = () => {};
  try {
    return strip(text);
  } finally {
    process.emitWarning = emitWarning;
  }
}

/** Evaluate the JavaScript of the file with a placeholder for every import. The modules it imports are not loaded. */
function evaluate(code: string): unknown {
  const names = parseImports(code).flatMap((declaration) => declaration.names).filter((name) => name !== '');
  const body = removeImports(code, () => true)
    .replace(/^[ \t]*import[ \t]*(['"])[^'"\n]+\1[ \t]*;?/gm, '')
    .replace(/^export default /m, 'return ');
  const values = names.map((name) => (name === 'defineSteps' ? (config: unknown) => config : placeholder()));
  return (new Function(...names, `"use strict";\n${body}`) as (...args: unknown[]) => unknown)(...values);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A function, or { run, canRespond: true }. What the file imports counts as a function (placeholder()). */
function isEntry(entry: unknown): boolean {
  if (typeof entry === 'function') return true;
  return isRecord(entry) && typeof entry.run === 'function' && (entry.canRespond === true || typeof entry.canRespond === 'function');
}

/** What the text of a steps.config.ts holds. */
export function readStepsConfig(text: string): StepsConfig {
  let code: string;
  let config: unknown;
  try {
    code = withoutTypes(text);
    config = evaluate(code);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw message.startsWith(STEPS_CONFIG_FILENAME) ? error : new Error(`${STEPS_CONFIG_FILENAME}: the file cannot be read (${message})`);
  }
  if (!isRecord(config)) fail('the file must have `export default defineSteps({ ... })`');
  const written = readWrittenSteps(code, (line) => fail(`line ${line}: ${WRITE_DIRECTLY}`));
  const { routes = [], ...rest } = config;
  if (!Array.isArray(routes)) fail(WRITE_DIRECTLY);
  const paths: Record<string, Record<string, number>> = {};
  for (const [path, steps] of Object.entries(rest)) {
    if (!isRecord(steps)) fail(WRITE_DIRECTLY);
    paths[path] = {};
    for (const [id, functions] of Object.entries(steps)) {
      if (!Array.isArray(functions)) fail(WRITE_DIRECTLY);
      if (!functions.every(isEntry)) fail(`"${id}" of ${path} must list functions, or { run, canRespond: true } for a function that can answer. Write run and canRespond themselves: what a spread of an import holds is not known here`);
      if (functions.length === 0 && written[path]?.[id] !== true) {
        fail(`"${id}" of ${path} is empty while the code is generated, so its functions would never be called. List them without a condition, and test the condition inside the function`);
      }
      paths[path][id] = functions.length;
    }
  }
  return { paths, routes: routes.map(readRoute) };
}

const SEGMENTS = /^(\/[A-Za-z0-9.~-][\w.~-]*)+$/;

function readRoute(route: unknown): ConfiguredRoute {
  if (!isRecord(route) || typeof route.path !== 'string') fail('the path of a route must be a string');
  const { path, methods, run } = route;
  if (!SEGMENTS.test(path) || path.split('/').some((segment) => /^\.+$/.test(segment))) fail(`"${path}" is not a path such as '/acme/status'`);
  if (!Array.isArray(methods) || methods.length === 0 || methods.some((method) => method !== 'GET' && method !== 'POST')) {
    fail(`methods of ${path} must list 'GET', 'POST' or both`);
  }
  if (typeof run !== 'function') fail(`run of ${path} must be a function`);
  return { path, methods: [...new Set(methods as ('GET' | 'POST')[])] };
}

/**
 * Refuse what the generation cannot run, before a file is written: a function
 * at a position it does not have, and a route on a path it already answers.
 */
export function checkStepsConfig(
  { paths, routes }: StepsConfig,
  endpoints: readonly StepEndpoint[],
  generatedPaths: ReadonlySet<string>,
): StepChanges {
  const gone: Array<StepChanges['gone'][number]> = [];
  for (const [path, steps] of Object.entries(paths)) {
    const positions = endpoints.find((endpoint) => endpoint.path === path)?.positions ?? [];
    for (const [id, count] of Object.entries(steps)) {
      if (positions.some((position) => position.id === id)) continue;
      if (count > 0) fail(`a function is placed after "${id}" of ${path}, which this generation does not have`);
      gone.push({ path, id });
    }
  }
  const seen = new Set<string>();
  for (const { path } of routes) {
    if (generatedPaths.has(path)) fail(`${path} is a path of the provider`);
    if (seen.has(path)) fail(`${path} is listed twice in routes`);
    seen.add(path);
  }
  const missing = endpoints.flatMap(({ path, positions }) =>
    positions.flatMap(({ id }, index) => (paths[path]?.[id] === undefined ? [{ path, id, after: positions[index - 1]?.id }] : [])),
  );
  return { missing, gone };
}
