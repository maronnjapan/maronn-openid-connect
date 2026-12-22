/**
 * Keep the logic of the provider off the framework
 * (apps/map/docs/design-provider-logic-off-the-framework.md).
 *
 * The files of the apps the CLI extracts from belong to two layers, by their
 * path. The edge routes, takes the values of a request out, builds the
 * response, renders the screens and assembles the dependencies: it may use
 * the framework. Everything else is shared: the steps, the functions below
 * them, the logic of the features, the stores and the resolvers. A shared
 * file must read the same on every framework, so:
 *
 *   1. a shared file imports no `hono*` and no `next*` module
 *      (`framework-import`)
 *   2. a function of a shared file takes and returns neither a framework
 *      context (`Context`, `WebContext`, `NextRequest`, a parameter `c: any`)
 *      nor the Fetch API types of the received request and the returned
 *      response (`Request`, `Response`, `Headers`, `FormData`)
 *      (`framework-type`, `context-parameter`)
 *   3. a mapper (`request.ts`) only takes values out of a Request: it throws
 *      nothing (`mapper-throw`) and imports nothing but types
 *      (`mapper-import`), and like a shared file it imports no framework
 *   4. the shared files and the mappers are the same in the Hono tree and
 *      under `_oidc-provider/` of the Next.js tree, apart from the extension
 *      of their relative imports and the index of a directory they import
 *      (`'../core/index.js'` in Hono, `'../core'` in Next.js)
 *      (`shared-file-missing`, `shared-file-differs`, `shared-file-unpaired`)
 *   5. every endpoint of the Hono tree is an endpoint of the Next.js tree:
 *      an endpoint.ts with the same `path` sits beside the Next.js file that
 *      holds its blocks (`endpoint-missing`) and reads the same apart from
 *      the line that imports defineEndpoint (`endpoint-differs`), and the
 *      step ids of the marker lines come in the same order in the Hono
 *      pipeline and in that Next.js file (`step-order`). The Next.js file is
 *      the Route Handler (route.ts), or the pipeline.ts of a screen whose
 *      blocks a page and a Route Handler share.
 *
 * core is a layer of its own, which none of these rules reads: one copy of it
 * sits in the Hono tree (`core/`) and the Next.js tree re-exports it from
 * `_oidc-provider/core/index.ts`. It is the processing the specifications
 * decide, below the shared files, and lint-core-imports.mjs keeps it to
 * itself.
 *
 * Every file keeps the rules: provider-layers-allowlist.json is empty. It is
 * read by rule ({ rule: [path, ...] }) so that a rule can be added before
 * every file keeps it; an entry whose file keeps the rule is an error too
 * (`allowlist-stale`), so the list only shrinks.
 *
 * Test files are not extracted and are not checked.
 *
 * Usage: node .github/scripts/lint-provider-layers.mjs (pnpm run lint)
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(new URL('../../packages/map-analysis/package.json', import.meta.url));
const { API } = await import(pathToFileURL(require.resolve('typescript/sync')).href);
const { serverFS } = await import(pathToFileURL(require.resolve('typescript/fs')).href);
const { SyntaxKind } = await import(pathToFileURL(require.resolve('typescript/ast')).href);
const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The Hono tree the CLI extracts from. */
export const HONO_ROOT = 'apps/hono/src/oidc-provider';
/** The Next.js tree the CLI extracts from. */
export const NEXTJS_ROOT = 'apps/nextjs/src/app';
/** The directory of the Next.js tree that holds the files of the Hono tree at the same relative paths. */
export const NEXTJS_PROVIDER = '_oidc-provider';
/** The list of the files that do not keep a rule yet, by rule. */
export const ALLOWLIST_PATH = '.github/scripts/provider-layers-allowlist.json';

/** The files of the Hono tree that are the edge by their path. */
const HONO_EDGE_FILES = new Set([
  // The assembly of the dependencies, the middleware and the options.
  'app.ts',
  'apply.ts',
  'cors.ts',
  // The values only the edge uses (a function of the app that takes a Request).
  'edge.ts',
  // What a handler needs from the framework.
  'endpoints/handler.ts',
  // The contract of a login method view, which renders with the context.
  'endpoints/login/login-method-view.ts',
  // The hooks of the features (with their routes) and the list the CLI renders.
  'features/feature.ts',
  'features/enabled.ts',
]);

/** The files under `_oidc-provider/` of the Next.js tree that are the edge by their path. */
const NEXTJS_EDGE_FILES = new Set(['provider.ts', 'http.ts']);

/**
 * The base names of the edge in both trees: the handlers, the screens, and
 * the meta of an endpoint, which sits beside the file that holds its blocks
 * (pipeline.ts in Hono, route.ts or pipeline.ts in Next.js) and lists the
 * steps of that file.
 */
const EDGE_BASENAMES = new Set(['pipeline.ts', 'page.ts', 'endpoint.ts']);

/** The base name of a mapper of a page or a Server Action of Next.js, which reads `next/headers`. */
const PAGE_MAPPER_BASENAME = 'page-request.ts';

/** The base name of a mapper: it takes the values of a Request out for the steps. */
const MAPPER_BASENAME = 'request.ts';

/** The type names a function of a shared file neither takes nor returns. */
const FRAMEWORK_TYPES = new Set(['Context', 'WebContext', 'NextRequest', 'Request', 'Response', 'Headers', 'FormData']);

/** The parameter names that hold a request context. */
const CONTEXT_NAMES = new Set(['c', '_c', 'ctx', 'context']);

const MARKER = /^[ \t]*\/\/ \[([a-z0-9-]+)\]/;

/** Whether a path is a test file. */
function isTestFile(path) {
  return /\.test\.[cm]?[jt]sx?$/.test(path);
}

/** Whether a module specifier names the framework of an app (`hono*`, `@hono/*`, `next*`). */
export function isFrameworkModule(specifier) {
  return /^(@hono\/|hono($|[/-])|next($|[/-]))/.test(specifier);
}

/** The directory of core in the Hono tree, and under `_oidc-provider/` of the Next.js tree. */
export const CORE_DIRECTORY = 'core';

/**
 * The layer of a file of the Hono tree, by its path relative to that tree:
 * `core`, `edge`, `mapper` or `shared`.
 */
export function honoLayerOf(path) {
  if (path.startsWith(`${CORE_DIRECTORY}/`)) return 'core';
  const base = posix.basename(path);
  if (base === MAPPER_BASENAME) return 'mapper';
  if (HONO_EDGE_FILES.has(path) || EDGE_BASENAMES.has(base)) return 'edge';
  // A JSX file renders a screen.
  if (base.endsWith('.tsx')) return 'edge';
  if (path.startsWith('pages/')) return 'edge';
  // The connection of a db kind needs the values of the runtime: its
  // instance.ts, and the entry modules that hand createDatabase() the context.
  if (path === 'db/index.ts' || /^db\/[^/]+\/(instance|index)\.ts$/.test(path)) return 'edge';
  // The registration of a feature: its routes and its hooks.
  if (/^features\/[^/]+\/feature\.ts$/.test(path)) return 'edge';
  return 'shared';
}

/**
 * The layer of a file of the Next.js tree, by its path relative to that tree.
 *
 * Outside `_oidc-provider/` everything is the edge (the Route Handlers, the
 * pages and the Server Actions). Under it the files sit at the relative
 * paths of the Hono tree and have the layer they have there; provider.ts,
 * http.ts and the mappers of the pages are the edge of Next.js.
 */
export function nextjsLayerOf(path) {
  if (!path.startsWith(`${NEXTJS_PROVIDER}/`)) return 'edge';
  const inner = path.slice(NEXTJS_PROVIDER.length + 1);
  if (NEXTJS_EDGE_FILES.has(inner) || posix.basename(inner) === PAGE_MAPPER_BASENAME) return 'edge';
  return honoLayerOf(inner);
}

/** The layer of a repository path, or undefined for a file outside both trees. */
export function layerOf(path) {
  if (path.startsWith(`${HONO_ROOT}/`)) return honoLayerOf(path.slice(HONO_ROOT.length + 1));
  if (path.startsWith(`${NEXTJS_ROOT}/`)) return nextjsLayerOf(path.slice(NEXTJS_ROOT.length + 1));
  return undefined;
}

/** The rightmost name of a type reference (`a.b.Context` is `Context`). */
function referencedName(typeName, file) {
  if (typeName === undefined) return undefined;
  if (typeName.kind === SyntaxKind.Identifier) return typeName.text;
  if (typeName.kind === SyntaxKind.QualifiedName) return typeName.right.text;
  return typeName.getText(file).split('.').pop();
}

/** The framework type names a type annotation mentions, in source order. */
function frameworkTypesIn(type, file) {
  const found = [];
  const visit = (node) => {
    if (node.kind === SyntaxKind.TypeReference) {
      const name = referencedName(node.typeName, file);
      if (name !== undefined && FRAMEWORK_TYPES.has(name)) found.push(name);
    } else if (node.kind === SyntaxKind.ImportType) {
      const name = referencedName(node.qualifier, file);
      if (name !== undefined && FRAMEWORK_TYPES.has(name)) found.push(name);
    }
    node.forEachChild(visit);
  };
  visit(type);
  return found;
}

/** Whether an import declaration binds nothing but types. */
function isTypeOnlyImport(statement) {
  const clause = statement.importClause;
  if (clause === undefined) return false;
  if (clause.isTypeOnly) return true;
  if (clause.name !== undefined) return false;
  const bindings = clause.namedBindings;
  if (bindings === undefined || bindings.kind !== SyntaxKind.NamedImports) return false;
  return bindings.elements.length > 0 && bindings.elements.every((element) => element.isTypeOnly);
}

/** Whether a re-export declaration re-exports nothing but types. */
function isTypeOnlyExport(statement) {
  if (statement.isTypeOnly) return true;
  const clause = statement.exportClause;
  if (clause === undefined || clause.kind !== SyntaxKind.NamedExports) return false;
  return clause.elements.length > 0 && clause.elements.every((element) => element.isTypeOnly);
}

const FUNCTION_KINDS = new Set([
  SyntaxKind.FunctionDeclaration,
  SyntaxKind.FunctionExpression,
  SyntaxKind.ArrowFunction,
  SyntaxKind.MethodDeclaration,
  SyntaxKind.MethodSignature,
  SyntaxKind.FunctionType,
  SyntaxKind.CallSignature,
  SyntaxKind.Constructor,
  SyntaxKind.ConstructSignature,
  SyntaxKind.ConstructorType,
  SyntaxKind.GetAccessor,
  SyntaxKind.SetAccessor,
]);

/** The name a function is reported by. */
function functionNameOf(node, file) {
  if (node.name !== undefined) return node.name.getText(file);
  const parent = node.parent;
  if (parent !== undefined && (parent.kind === SyntaxKind.VariableDeclaration || parent.kind === SyntaxKind.PropertyAssignment || parent.kind === SyntaxKind.PropertySignature || parent.kind === SyntaxKind.TypeAliasDeclaration) && parent.name !== undefined) {
    return parent.name.getText(file);
  }
  return 'a function';
}

/** The violations of rules 1 to 3 in one parsed file of a layer. */
function lintFile(path, layer, file) {
  const violations = [];
  const lineOf = (node) => file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
  const report = (node, rule, message) => violations.push({ path, line: lineOf(node), rule, message });
  const importsFramework = (node, specifier) => {
    if (isFrameworkModule(specifier)) {
      report(node, 'framework-import', `imports '${specifier}': ${layer === 'mapper' ? 'a mapper' : 'a shared file'} must read the same on every framework, so the framework stays at the edge (a pipeline, a page, the assembly of the dependencies)`);
    }
  };
  const visit = (node) => {
    if (node.kind === SyntaxKind.ImportDeclaration) {
      const specifier = node.moduleSpecifier.text;
      importsFramework(node, specifier);
      if (layer === 'mapper' && !isTypeOnlyImport(node)) {
        report(node, 'mapper-import', `imports a value from '${specifier}': a mapper only takes values out of the request, so it imports nothing but types (the step that reads the values validates them)`);
      }
    } else if (node.kind === SyntaxKind.ExportDeclaration && node.moduleSpecifier !== undefined) {
      const specifier = node.moduleSpecifier.text;
      importsFramework(node, specifier);
      if (layer === 'mapper' && !isTypeOnlyExport(node)) {
        report(node, 'mapper-import', `re-exports a value from '${specifier}': a mapper imports nothing but types`);
      }
    } else if (node.kind === SyntaxKind.CallExpression && node.expression.kind === SyntaxKind.ImportKeyword) {
      const argument = node.arguments[0];
      const specifier = argument !== undefined && argument.kind === SyntaxKind.StringLiteral ? argument.text : argument?.getText(file) ?? '';
      importsFramework(node, specifier);
      if (layer === 'mapper') report(node, 'mapper-import', `imports '${specifier}' dynamically: a mapper imports nothing but types`);
    } else if (node.kind === SyntaxKind.ImportType) {
      const argument = node.argument;
      const literal = argument?.literal;
      if (literal !== undefined && literal.kind === SyntaxKind.StringLiteral) importsFramework(node, literal.text);
    } else if (node.kind === SyntaxKind.ThrowStatement && layer === 'mapper') {
      report(node, 'mapper-throw', 'throws: a mapper returns the values as they are (null for a missing one), and the step that reads them decides the error');
    }
    if (layer === 'shared' && FUNCTION_KINDS.has(node.kind)) {
      const name = functionNameOf(node, file);
      for (const parameter of node.parameters ?? []) {
        const parameterName = parameter.name.getText(file);
        if (parameter.type === undefined) continue;
        if (parameter.type.kind === SyntaxKind.AnyKeyword && CONTEXT_NAMES.has(parameterName)) {
          report(parameter, 'context-parameter', `${name} takes the request context (${parameterName}: any): a shared function takes typed dependencies (a Pick of ProviderDependencies) and values`);
        }
        for (const type of frameworkTypesIn(parameter.type, file)) {
          report(parameter, 'framework-type', `${name} takes ${type} (${parameterName}): a shared function takes the values a mapper took out of the request, not the request of a framework or of the Fetch API`);
        }
      }
      if (node.type !== undefined) {
        for (const type of frameworkTypesIn(node.type, file)) {
          report(node.type, 'framework-type', `${name} returns ${type}: a shared function returns a value or the description of a response (EndpointResponse), and the edge builds the response`);
        }
      }
    }
    node.forEachChild(visit);
  };
  visit(file);
  return violations;
}

/**
 * The violations of rules 1 to 3 in source files ({ path, source }, with
 * repository paths), parsed together in one compiler snapshot. The files of
 * the edge, the test files and the files outside both trees are skipped.
 */
export function lintSources(sources, repositoryRoot = REPOSITORY_ROOT) {
  const inputs = sources
    .filter(({ path }) => /\.tsx?$/.test(path) && !/\.d\.ts$/.test(path) && !isTestFile(path))
    .map((source) => ({ ...source, layer: layerOf(source.path) }))
    .filter(({ layer }) => layer === 'shared' || layer === 'mapper');
  if (inputs.length === 0) return [];
  const configPath = join(repositoryRoot, '.github', 'scripts', 'tsconfig.provider-layers.json');
  const files = new Map(inputs.map(({ path, source }) => [resolve(repositoryRoot, path), source]));
  const virtual = new Map(files);
  virtual.set(configPath, JSON.stringify({
    compilerOptions: { noLib: true, noResolve: true, types: [], jsx: 'preserve', target: 'esnext' },
    files: [...files.keys()],
  }));
  const api = new API({
    cwd: repositoryRoot,
    fs: {
      readFile: (path) => virtual.get(path) ?? serverFS.useOS,
      fileExists: (path) => (virtual.has(path) ? true : serverFS.useOS),
      directoryExists: serverFS.useOS,
      getAccessibleEntries: serverFS.useOS,
      realpath: serverFS.useOS,
      stat: serverFS.useOS,
      writeFile: serverFS.useOS,
      removeFile: serverFS.useOS,
    },
  });
  try {
    const snapshot = api.createSnapshot({ openProjects: [configPath] });
    const project = snapshot.getProject(configPath);
    if (project === undefined) throw new Error('The provider-layer lint could not open its virtual TypeScript project');
    const violations = [];
    for (const { path, layer } of inputs) {
      const file = project.program.getSourceFile(resolve(repositoryRoot, path));
      if (file === undefined) throw new Error(`The provider-layer lint could not parse ${path}`);
      violations.push(...lintFile(path, layer, file));
    }
    return violations;
  } finally {
    api.close();
  }
}

/**
 * A source with the `.js` extension of its relative module specifiers
 * dropped, and the `/index` of a directory they import: the Hono tree writes
 * `'./config.js'` and `'../core/index.js'` where the Next.js tree writes
 * `'./config'` and `'../core'`.
 */
export function normalizeImportExtensions(source) {
  return source.replace(/(['"])(\.{1,2}\/[^'"\n]*?)(?:\.js)?\1/g, (_match, quote, path) => `${quote}${path.replace(/\/index$/, '')}${quote}`);
}

/** The step ids of the marker lines of a source, in order. */
export function markerIdsOf(source) {
  return source.split('\n').flatMap((line) => {
    const match = MARKER.exec(line);
    return match === null ? [] : [match[1]];
  });
}

/** The `path` an endpoint.ts gives to defineEndpoint(). */
function endpointPathOf(source) {
  return /defineEndpoint\(\{[\s\S]*?\bpath:\s*'([^']+)'/.exec(source)?.[1];
}

/** An endpoint.ts without the line that imports defineEndpoint: the only line that differs between the trees. */
function endpointMetaOf(source) {
  return source.replace(/^import \{ defineEndpoint \} from '[^']*';\n/m, '');
}

/**
 * The violations of rules 4 and 5: `hono` and `nextjs` map the paths of the
 * non-test files of each tree (relative to the tree) to their source.
 */
export function lintTrees(hono, nextjs) {
  const violations = [];
  const paired = (layer) => layer === 'shared' || layer === 'mapper';
  for (const [path, source] of hono) {
    if (!paired(honoLayerOf(path))) continue;
    const twin = `${NEXTJS_PROVIDER}/${path}`;
    const twinPath = `${NEXTJS_ROOT}/${twin}`;
    const other = nextjs.get(twin);
    if (other === undefined) {
      violations.push({ path: twinPath, line: 1, rule: 'shared-file-missing', message: `is missing: ${HONO_ROOT}/${path} is a shared file, so the Next.js tree holds the same file at the same relative path` });
    } else if (normalizeImportExtensions(other) !== normalizeImportExtensions(source)) {
      violations.push({ path: twinPath, line: 1, rule: 'shared-file-differs', message: `differs from ${HONO_ROOT}/${path}: a shared file is the same in both trees (apart from the .js extension of its relative imports)` });
    }
  }
  for (const path of nextjs.keys()) {
    if (!path.startsWith(`${NEXTJS_PROVIDER}/`) || !paired(nextjsLayerOf(path))) continue;
    const inner = path.slice(NEXTJS_PROVIDER.length + 1);
    if (hono.has(inner) && paired(honoLayerOf(inner))) continue;
    violations.push({ path: `${NEXTJS_ROOT}/${path}`, line: 1, rule: 'shared-file-unpaired', message: `has no shared file at ${HONO_ROOT}/${inner}: a shared file lives in both trees, and what only Next.js needs belongs to its edge (a Route Handler, a page, provider.ts, http.ts)` });
  }
  // The endpoints of the Next.js tree, by their path: the endpoint.ts and the
  // file beside it that holds the blocks (the pipeline.ts of a screen, or
  // else the Route Handler).
  const endpoints = new Map();
  for (const [path, source] of nextjs) {
    if (posix.basename(path) !== 'endpoint.ts' || path.startsWith(`${NEXTJS_PROVIDER}/`)) continue;
    const endpointPath = endpointPathOf(source);
    const directory = posix.dirname(path);
    const blocks = [`${directory}/pipeline.ts`, `${directory}/route.ts`].find((file) => nextjs.has(file));
    if (endpointPath !== undefined && blocks !== undefined) endpoints.set(endpointPath, { meta: path, blocks });
  }
  for (const [path, source] of hono) {
    if (posix.basename(path) !== 'endpoint.ts') continue;
    const endpointPath = endpointPathOf(source);
    if (endpointPath === undefined) continue;
    const twin = endpoints.get(endpointPath);
    if (twin === undefined) {
      violations.push({ path: `${HONO_ROOT}/${path}`, line: 1, rule: 'endpoint-missing', message: `has no endpoint.ts for ${endpointPath} beside a route.ts or a pipeline.ts of the Next.js tree: an endpoint is served, with the same steps, in both trees` });
      continue;
    }
    if (endpointMetaOf(nextjs.get(twin.meta)) !== endpointMetaOf(source)) {
      violations.push({ path: `${NEXTJS_ROOT}/${twin.meta}`, line: 1, rule: 'endpoint-differs', message: `differs from ${HONO_ROOT}/${path}: the meta of an endpoint is the same in both trees (apart from the line that imports defineEndpoint)` });
    }
    const pipeline = `${posix.dirname(path)}/pipeline.ts`;
    const ids = markerIdsOf(hono.get(pipeline) ?? '');
    if (ids.length === 0) continue;
    const others = markerIdsOf(nextjs.get(twin.blocks));
    const at = ids.findIndex((id, index) => others[index] !== id);
    if (at !== -1 || others.length !== ids.length) {
      const index = at === -1 ? ids.length : at;
      violations.push({ path: `${HONO_ROOT}/${pipeline}`, line: 1, rule: 'step-order', message: `and ${NEXTJS_ROOT}/${twin.blocks} list different steps for ${endpointPath}: step ${index + 1} is [${ids[index] ?? '(none)'}] in Hono and [${others[index] ?? '(none)'}] in Next.js` });
    }
  }
  return violations;
}

/**
 * Split violations by the allowlist ({ rule: [path, ...] }): the ones to
 * report, and an `allowlist-stale` violation for every entry no violation
 * matches.
 */
export function applyAllowlist(violations, allowlist) {
  const used = new Set();
  const reported = [];
  for (const violation of violations) {
    if ((allowlist[violation.rule] ?? []).includes(violation.path)) used.add(`${violation.rule}\n${violation.path}`);
    else reported.push(violation);
  }
  for (const [rule, paths] of Object.entries(allowlist)) {
    for (const path of paths) {
      if (!used.has(`${rule}\n${path}`)) {
        reported.push({ path: ALLOWLIST_PATH, line: 1, rule: 'allowlist-stale', message: `lists ${path} under ${rule}, but that file keeps the rule now: remove the entry` });
      }
    }
  }
  return reported;
}

/** The non-test source files of a tree, as a map from the path relative to the tree to the source. */
function readTree(repositoryRoot, root) {
  const directory = join(repositoryRoot, root);
  const files = new Map();
  if (!existsSync(directory)) return files;
  const walk = (current) => {
    for (const entry of readdirSync(current).sort()) {
      const path = join(current, entry);
      if (statSync(path).isDirectory()) {
        if (entry !== 'node_modules') walk(path);
      } else if (/\.tsx?$/.test(entry) && !/\.d\.ts$/.test(entry) && !isTestFile(entry)) {
        files.set(relative(directory, path).split('\\').join('/'), readFileSync(path, 'utf8'));
      }
    }
  };
  walk(directory);
  return files;
}

/** Every violation of the repository, before the allowlist. */
export function collectViolations(repositoryRoot) {
  const hono = readTree(repositoryRoot, HONO_ROOT);
  const nextjs = readTree(repositoryRoot, NEXTJS_ROOT);
  const sources = [
    ...[...hono].map(([path, source]) => ({ path: `${HONO_ROOT}/${path}`, source })),
    ...[...nextjs].map(([path, source]) => ({ path: `${NEXTJS_ROOT}/${path}`, source })),
  ];
  return [...lintSources(sources, repositoryRoot), ...lintTrees(hono, nextjs)];
}

/** The violations of the repository that the allowlist does not cover, and its stale entries. */
export function lintRepository(repositoryRoot) {
  const allowlistFile = join(repositoryRoot, ALLOWLIST_PATH);
  const allowlist = existsSync(allowlistFile) ? JSON.parse(readFileSync(allowlistFile, 'utf8')) : {};
  return applyAllowlist(collectViolations(repositoryRoot), allowlist);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const violations = lintRepository(REPOSITORY_ROOT);
  for (const violation of violations) {
    console.error(`${violation.path}:${violation.line}: ${violation.rule}: ${violation.message}`);
  }
  if (violations.length > 0) {
    console.error(`\n${violations.length} provider layer violation(s).`);
    process.exitCode = 1;
  } else {
    console.log('Provider layers verified.');
  }
}
