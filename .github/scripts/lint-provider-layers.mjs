/**
 * Keep the provider off the framework, but for one file
 * (apps/map/docs/design-one-file-per-framework.md).
 *
 * Moving the provider to another framework means writing one file: the file
 * of the framework (hono.ts; nextjs.ts with the route.ts and page.tsx files
 * that name their endpoint to it). It registers the paths, turns the request
 * of the framework into the values the provider takes, and turns the Response
 * of the provider into the answer of the framework. Every file of the apps the
 * CLI extracts from belongs to one layer, by its path:
 *
 *   - framework: the file of the framework, and in Next.js everything outside
 *     `_oidc-provider/`. The only layer that may import the framework
 *   - handler: what answers a request, from the Web-standard Request to the
 *     Response (pipeline.ts, endpoint.ts, endpoints/handler.ts,
 *     endpoints/serve.ts, cors.ts)
 *   - edge: the screens, the assembly of the dependencies, the registration
 *     of the features and the connection of the database. They may take a
 *     Request, and differ between the trees where the screens are rendered or
 *     the settings are read in another way
 *   - mapper: takes the values of a Request out for the steps (request.ts)
 *   - shared: everything else, that is the steps, the functions below them,
 *     the logic of the features, the stores and the resolvers
 *
 * So:
 *
 *   1. only the framework layer imports a framework (`hono*`, `next*`,
 *      `express`, `fastify`) (`framework-import`). A `.tsx` file of the Hono
 *      tree renders its JSX with the JSX runtime of Hono, which renders to a
 *      string and needs no app of Hono (`hono/jsx`, `hono/html`)
 *   2. a function of a shared file takes and returns neither a framework
 *      context (`Context`, `WebContext`, `NextRequest`, a parameter `c: any`)
 *      nor the Fetch API types of the received request and the returned
 *      response (`Request`, `Response`, `Headers`, `FormData`)
 *      (`framework-type`, `context-parameter`)
 *   3. a mapper (`request.ts`) only takes values out of a Request: it throws
 *      nothing (`mapper-throw`) and imports nothing but types
 *      (`mapper-import`)
 *   4. the handlers, the shared files and the mappers are the same in the
 *      Hono tree and under `_oidc-provider/` of the Next.js tree, apart from
 *      the extension of their relative imports and the index of a directory
 *      they import (`'../core/index.js'` in Hono, `'../core'` in Next.js)
 *      (`shared-file-missing`, `shared-file-differs`, `shared-file-unpaired`).
 *      The steps of an endpoint and their order are therefore the same too
 *   5. every endpoint of the Hono tree is served by the Next.js tree: a
 *      route.ts or a page.tsx sits at its path (`endpoint-missing`)
 *   6. no file under `_oidc-provider/` has the name of a file Next.js reads
 *      itself (`page.*`, `layout.*`, `route.*`): the editor plugin of Next.js
 *      takes it for an entry of the App Router and reports its exports as
 *      errors (`app-router-name`)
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

/** The file of the framework, relative to the provider of its tree. */
const FRAMEWORK_FILES = { hono: 'hono.ts', nextjs: 'nextjs.ts' };

/** The base names of the handlers: the blocks of an endpoint, and its meta, which lists the steps of the blocks. */
const HANDLER_BASENAMES = new Set(['pipeline.ts', 'endpoint.ts']);

/** The files that answer the requests of every endpoint: what a handler is and takes, the call of a route, and CORS. */
const HANDLER_FILES = new Set(['endpoints/handler.ts', 'endpoints/serve.ts', 'cors.ts']);

/** The base names of the screens: what builds the Response of a page, or its React elements. */
const SCREEN_BASENAMES = new Set(['page.ts', 'pages.ts', 'screens.ts']);

/** The files that are the edge by their path. */
const EDGE_FILES = new Set([
  // The assembly of the dependencies and the options; provider.ts is where a Next.js project sets them.
  'app.ts',
  'provider.ts',
  // Runs an endpoint or a page with the dependencies of provider.ts, for the file of the framework (Next.js).
  'handle.ts',
  // The values only the edge uses (a function of the app that takes a Request).
  'edge.ts',
  // The contract of a login method view: what it renders to depends on the tree.
  'endpoints/login/login-method-view.ts',
  // The hooks of the features (with their routes) and the list the CLI renders.
  'features/feature.ts',
  'features/enabled.ts',
]);

/** The base name of a mapper: it takes the values of a Request out for the steps. */
const MAPPER_BASENAME = 'request.ts';

/** The type names a function of a shared file neither takes nor returns. */
const FRAMEWORK_TYPES = new Set(['Context', 'WebContext', 'NextRequest', 'Request', 'Response', 'Headers', 'FormData']);

/** The parameter names that hold a request context. */
const CONTEXT_NAMES = new Set(['c', '_c', 'ctx', 'context']);

/** Whether a path is a test file. */
function isTestFile(path) {
  return /\.test\.[cm]?[jt]sx?$/.test(path);
}

/** Whether a module specifier names a framework (`hono*`, `@hono/*`, `next*`, `express*`, `fastify*`, `@fastify/*`). */
export function isFrameworkModule(specifier) {
  return /^(@hono\/|@fastify\/|(hono|next|express|fastify)($|[/-]))/.test(specifier);
}

/** Whether a module specifier names what the JSX of a file is rendered with: the JSX runtime of Hono. */
function isJsxModule(path, specifier) {
  return path.endsWith('.tsx') && /^hono\/(jsx($|\/)|html$)/.test(specifier);
}

/** The directory of core in the Hono tree, and under `_oidc-provider/` of the Next.js tree. */
export const CORE_DIRECTORY = 'core';

/**
 * The layer of a file, by its path relative to the provider of its tree
 * (`oidc-provider/` in Hono, `_oidc-provider/` in Next.js): `core`,
 * `framework`, `handler`, `edge`, `mapper` or `shared`.
 */
function layerWithin(path, frameworkFile) {
  if (path === frameworkFile) return 'framework';
  if (path.startsWith(`${CORE_DIRECTORY}/`)) return 'core';
  const base = posix.basename(path);
  if (base === MAPPER_BASENAME) return 'mapper';
  if (HANDLER_BASENAMES.has(base) || HANDLER_FILES.has(path)) return 'handler';
  // A JSX file renders a screen.
  if (SCREEN_BASENAMES.has(base) || base.endsWith('.tsx') || path.startsWith('pages/')) return 'edge';
  if (EDGE_FILES.has(path)) return 'edge';
  // The connection of a db kind needs the values of the runtime: its
  // instance.ts, and the entry modules that hand createDatabase() the request.
  if (path === 'db/index.ts' || /^db\/[^/]+\/(instance|index)\.ts$/.test(path)) return 'edge';
  // The registration of a feature: its routes and its hooks.
  if (/^features\/[^/]+\/feature\.ts$/.test(path)) return 'edge';
  return 'shared';
}

/** The layer of a file of the Hono tree, by its path relative to that tree. */
export function honoLayerOf(path) {
  return layerWithin(path, FRAMEWORK_FILES.hono);
}

/**
 * The layer of a file of the Next.js tree, by its path relative to that tree.
 *
 * Next.js routes by the file system, so everything outside `_oidc-provider/`
 * (the route.ts and page.tsx files, the layout, the error boundaries) belongs
 * to the framework.
 */
export function nextjsLayerOf(path) {
  if (!path.startsWith(`${NEXTJS_PROVIDER}/`)) return 'framework';
  return layerWithin(path.slice(NEXTJS_PROVIDER.length + 1), FRAMEWORK_FILES.nextjs);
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
    if (isFrameworkModule(specifier) && !isJsxModule(path, specifier)) {
      report(node, 'framework-import', `imports '${specifier}': only the file of the framework (${FRAMEWORK_FILES.hono}, ${FRAMEWORK_FILES.nextjs}) knows the framework; take the value it turns the request into (ProviderRequest, EndpointInput), or add the value there`);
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
          report(node.type, 'framework-type', `${name} returns ${type}: a shared function returns a value or the description of a response (EndpointResponse), and toResponse() of endpoints/handler.ts builds the response`);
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
 * the framework, core, the test files and the files outside both trees are
 * skipped.
 */
export function lintSources(sources, repositoryRoot = REPOSITORY_ROOT) {
  const inputs = sources
    .filter(({ path }) => /\.tsx?$/.test(path) && !/\.d\.ts$/.test(path) && !isTestFile(path))
    .map((source) => ({ ...source, layer: layerOf(source.path) }))
    .filter(({ layer }) => layer !== undefined && layer !== 'framework' && layer !== 'core');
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

/** The `path` an endpoint.ts gives to defineEndpoint(). */
function endpointPathOf(source) {
  return /defineEndpoint\(\{[\s\S]*?\bpath:\s*'([^']+)'/.exec(source)?.[1];
}

/** The layers whose files are the same in both trees. */
const PAIRED_LAYERS = new Set(['handler', 'shared', 'mapper']);

/** The URL path a file of app/ serves, without the route groups, which URLs do not have (`(ciba)/ciba/route.ts` is `/ciba`). */
function servedPathOf(path) {
  const directory = posix.dirname(path).split('/').filter((segment) => segment !== '.' && !/^\(.*\)$/.test(segment));
  return `/${directory.join('/')}`;
}

/**
 * The violations of rules 4 and 5: `hono` and `nextjs` map the paths of the
 * non-test files of each tree (relative to the tree) to their source.
 */
export function lintTrees(hono, nextjs) {
  const violations = [];
  for (const [path, source] of hono) {
    if (!PAIRED_LAYERS.has(honoLayerOf(path))) continue;
    const twin = `${NEXTJS_PROVIDER}/${path}`;
    const twinPath = `${NEXTJS_ROOT}/${twin}`;
    const other = nextjs.get(twin);
    if (other === undefined) {
      violations.push({ path: twinPath, line: 1, rule: 'shared-file-missing', message: `is missing: ${HONO_ROOT}/${path} does not depend on the framework, so the Next.js tree holds the same file at the same relative path` });
    } else if (normalizeImportExtensions(other) !== normalizeImportExtensions(source)) {
      violations.push({ path: twinPath, line: 1, rule: 'shared-file-differs', message: `differs from ${HONO_ROOT}/${path}: a file that does not depend on the framework is the same in both trees (apart from the .js extension of its relative imports)` });
    }
  }
  for (const path of nextjs.keys()) {
    if (!path.startsWith(`${NEXTJS_PROVIDER}/`) || !PAIRED_LAYERS.has(nextjsLayerOf(path))) continue;
    const inner = path.slice(NEXTJS_PROVIDER.length + 1);
    if (hono.has(inner)) continue;
    violations.push({ path: `${NEXTJS_ROOT}/${path}`, line: 1, rule: 'shared-file-unpaired', message: `has no file at ${HONO_ROOT}/${inner}: a file that does not depend on the framework lives in both trees, and what only Next.js needs belongs to ${FRAMEWORK_FILES.nextjs}, to the files outside ${NEXTJS_PROVIDER}/ or to the screens` });
  }
  for (const path of nextjs.keys()) {
    if (!path.startsWith(`${NEXTJS_PROVIDER}/`) || !/^(page|layout|route)\.[^.]+$/.test(posix.basename(path))) continue;
    violations.push({ path: `${NEXTJS_ROOT}/${path}`, line: 1, rule: 'app-router-name', message: `has the name of a file of the App Router, but is none: name it otherwise (pages.tsx, for the screens of an endpoint), or the editor plugin of Next.js reports its exports as errors` });
  }
  const served = new Set(
    [...nextjs.keys()]
      .filter((path) => !path.startsWith(`${NEXTJS_PROVIDER}/`) && ['route.ts', 'page.tsx'].includes(posix.basename(path)))
      .map(servedPathOf),
  );
  for (const [path, source] of hono) {
    if (posix.basename(path) !== 'endpoint.ts') continue;
    const endpointPath = endpointPathOf(source);
    if (endpointPath === undefined || served.has(endpointPath)) continue;
    violations.push({ path: `${HONO_ROOT}/${path}`, line: 1, rule: 'endpoint-missing', message: `has no route.ts and no page.tsx for ${endpointPath} in ${NEXTJS_ROOT}: an endpoint is served in both trees` });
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
