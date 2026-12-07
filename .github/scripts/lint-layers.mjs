/**
 * Keep the provider's logic out of the frameworks: the layers of
 * apps/map/docs/design-framework-independence.md.
 *
 * The roots the CLI extracts from (apps/hono/src/oidc-provider,
 * apps/nextjs/src/app) hold two layers, told apart by the path of a file:
 *
 *   - the edge: the routing and the handlers (pipeline.ts and page.ts of
 *     Hono, route.ts and the Server Actions of Next.js, endpoint.ts), the
 *     mappers of the request (request.ts), the responses and the views
 *     (*.tsx, pages/ of Hono, http.ts and html.ts of Next.js, and the
 *     screens.ts of the screens a Next.js Route Handler answers with in HTML,
 *     since Next.js renders no React from a Route Handler), and the
 *     assembly of the app and of the dependencies (app.ts, apply.ts, cors.ts,
 *     endpoints/handler.ts, provider.ts, the connections of db/, the feature
 *     registry, and edge.ts: the functions of the app that take the Request,
 *     which stay out of the dependencies). It may use Hono and Next.js.
 *   - the shared side: every other file (the steps, the functions under them,
 *     the logic of the features, the stores and the resolvers). Hono and
 *     Next.js run the same files, at the same path under oidc-provider/ and
 *     _oidc-provider/.
 *
 * The rules:
 *
 *   - shared-imports-framework: a shared file imports neither hono nor next
 *   - shared-signature-framework: no function of a shared file takes an `any`
 *     parameter (the context of a framework), or takes or returns Context,
 *     WebContext, NextRequest, NextResponse, Request, Response, Headers or
 *     FormData. An outgoing request is no incoming one: the fetch passed in
 *     (typeof fetch) stays allowed, and core reads its responses
 *   - mapper-throws, mapper-imports-value: a mapper (request.ts) only takes
 *     the values out of the request; it throws nothing and imports only types
 *   - steps-differ: an endpoint both trees serve (endpoint.ts, by its path)
 *     runs the same steps in the same order
 *   - shared-file-differs: a shared file or a mapper at the same path in both
 *     trees has the same content, apart from the .js of relative imports
 *
 * lint-layers.allowlist.json lists, by rule, the files allowed to break that
 * rule. The list is empty: fix a new violation instead of listing it. A
 * listed file that keeps to its rule fails the lint too, so the list only
 * shrinks. Test files are not checked.
 *
 * Usage: node .github/scripts/lint-layers.mjs (pnpm run lint)
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(new URL('../../packages/map-analysis/package.json', import.meta.url));
const { API } = await import(pathToFileURL(require.resolve('typescript/unstable/sync')).href);
const { SyntaxKind } = await import(pathToFileURL(require.resolve('typescript/unstable/ast')).href);
const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The path of the allowlist (the files allowed to break a rule, by rule), from the repository root. */
export const ALLOWLIST_PATH = '.github/scripts/lint-layers.allowlist.json';

/** The rules an entry of the allowlist may name. */
export const RULES = [
  'shared-imports-framework', 'shared-signature-framework', 'mapper-throws', 'mapper-imports-value', 'steps-differ', 'shared-file-differs',
];

const HONO_ROOT = 'apps/hono/src/oidc-provider';
const NEXTJS_ROOT = 'apps/nextjs/src/app';
const NEXTJS_SHARED_ROOT = `${NEXTJS_ROOT}/_oidc-provider`;
/** The edge modules of either tree, by the same path under its shared root. */
const COMMON_EDGE = new Set(['db/index.ts', 'edge.ts', 'features/feature.ts', 'features/enabled.ts']);
/** The edge modules of the Hono tree. */
const HONO_EDGE = new Set(['app.ts', 'apply.ts', 'cors.ts', 'endpoints/handler.ts']);
/** The edge modules of _oidc-provider/ in Next.js. */
const NEXTJS_EDGE = new Set(['provider.ts', 'http.ts', 'html.ts']);
const FRAMEWORK_MODULE = /^@?(?:hono|next)(?:\/|$)/;
const FRAMEWORK_TYPES = new Set(['Context', 'WebContext', 'NextRequest', 'NextResponse', 'Request', 'Response', 'Headers', 'FormData']);
const FUNCTION_KINDS = new Set([
  SyntaxKind.FunctionDeclaration, SyntaxKind.FunctionExpression, SyntaxKind.ArrowFunction, SyntaxKind.MethodDeclaration,
  SyntaxKind.MethodSignature, SyntaxKind.Constructor, SyntaxKind.GetAccessor, SyntaxKind.SetAccessor,
  SyntaxKind.CallSignature, SyntaxKind.ConstructSignature, SyntaxKind.FunctionType, SyntaxKind.ConstructorType,
]);
/** A relative module specifier with the .js extension Hono writes and Next.js leaves out. */
const JS_EXTENSION = /(['"])(\.{1,2}\/[^'"\n]*?)\.js\1/g;
/** The directive of a module of Server Actions, after the comments that may precede it. */
const USE_SERVER = /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*(['"])use server\1/;

/** Whether a path is a test, a test helper or a declaration, none of which is checked. */
function isTestOrDeclaration(path) {
  return /\.test\.tsx?$/.test(path)
    || /(^|\/)test-helpers\.ts$/.test(path)
    || path.includes('/__tests__/')
    || /\.d\.ts$/.test(path);
}

/** The layer of a file under oidc-provider/ (Hono) or _oidc-provider/ (Next.js), from its path there. */
function sharedRootLayer(rel, edges) {
  const name = posix.basename(rel);
  if (name === 'request.ts') return 'mapper';
  if (rel.endsWith('.tsx') || name === 'endpoint.ts' || COMMON_EDGE.has(rel) || edges.has(rel)) return 'edge';
  if (/^db\/[^/]+\/(index|instance)\.ts$/.test(rel) || /^features\/[^/]+\/feature\.ts$/.test(rel)) return 'edge';
  return 'shared';
}

/**
 * The tree and the layer of a file, from its path from the repository root:
 * { tree, layer, counterpart } with layer 'edge', 'shared' or 'mapper' and
 * counterpart the path of the same file in the other tree (none for the App
 * Router files of Next.js outside _oidc-provider/). Undefined for a file
 * outside the two trees, a test and a declaration.
 */
export function layerOf(path, source = '') {
  if (!/\.tsx?$/.test(path) || isTestOrDeclaration(path)) return undefined;
  if (path.startsWith(`${HONO_ROOT}/`)) {
    const rel = path.slice(HONO_ROOT.length + 1);
    const handler = rel.startsWith('pages/') || /(^|\/)(pipeline|page)\.ts$/.test(rel);
    const layer = handler ? 'edge' : sharedRootLayer(rel, HONO_EDGE);
    return { tree: 'hono', layer, counterpart: `${NEXTJS_SHARED_ROOT}/${rel}` };
  }
  if (path.startsWith(`${NEXTJS_SHARED_ROOT}/`)) {
    const rel = path.slice(NEXTJS_SHARED_ROOT.length + 1);
    return { tree: 'nextjs', layer: sharedRootLayer(rel, NEXTJS_EDGE), counterpart: `${HONO_ROOT}/${rel}` };
  }
  if (path.startsWith(`${NEXTJS_ROOT}/`)) {
    const name = posix.basename(path);
    if (name === 'request.ts') return { tree: 'nextjs', layer: 'mapper' };
    const edge =
      path.endsWith('.tsx') || name === 'route.ts' || name === 'endpoint.ts' || name === 'screens.ts' || USE_SERVER.test(source);
    return { tree: 'nextjs', layer: edge ? 'edge' : 'shared' };
  }
  return undefined;
}

/**
 * The modules a file refers to: import and export declarations, import()
 * calls and import types, with whether each brings in types only.
 */
function moduleReferences(file) {
  const references = [];
  const add = (node, specifier, typeOnly) => {
    if (specifier?.kind === SyntaxKind.StringLiteral) references.push({ node, specifier: specifier.text, typeOnly });
  };
  function visit(node) {
    if (node.kind === SyntaxKind.ImportDeclaration) {
      const clause = node.importClause;
      const elements = clause?.namedBindings?.elements;
      const typeOnly = clause !== undefined && (clause.isTypeOnly
        || (clause.name === undefined && elements !== undefined && elements.length > 0 && elements.every((element) => element.isTypeOnly)));
      add(node, node.moduleSpecifier, typeOnly);
    } else if (node.kind === SyntaxKind.ExportDeclaration && node.moduleSpecifier !== undefined) {
      const elements = node.exportClause?.elements;
      add(node, node.moduleSpecifier, node.isTypeOnly || (elements !== undefined && elements.length > 0 && elements.every((element) => element.isTypeOnly)));
    } else if (node.kind === SyntaxKind.CallExpression && node.expression.kind === SyntaxKind.ImportKeyword) {
      add(node, node.arguments[0], false);
    } else if (node.kind === SyntaxKind.ImportType) {
      add(node, node.argument?.literal, true);
    }
    node.forEachChild(visit);
  }
  file.forEachChild(visit);
  return references;
}

/** The names of the framework types a type annotation refers to, in order. */
function frameworkTypesIn(typeNode) {
  const names = [];
  function visit(node) {
    if (node.kind === SyntaxKind.TypeReference) {
      const name = node.typeName.kind === SyntaxKind.Identifier ? node.typeName.text : node.typeName.right.text;
      if (FRAMEWORK_TYPES.has(name)) names.push(name);
    }
    node.forEachChild(visit);
  }
  if (typeNode !== undefined) visit(typeNode);
  return names;
}

/** A readable name of a function: its own, or that of the declaration, property or type it defines. */
function functionName(node, file) {
  if (node.name !== undefined) return node.name.getText(file);
  for (let parent = node.parent; parent !== undefined && parent.kind !== SyntaxKind.SourceFile; parent = parent.parent) {
    if (parent.name !== undefined) return parent.name.getText(file);
  }
  return 'a function';
}

/** The line of a node, from 1. */
function lineOf(node, file) {
  return file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
}

/** The violations of a shared file: the framework modules it imports and the framework values its functions take or return. */
function lintShared(path, file) {
  const violations = [];
  for (const { node, specifier } of moduleReferences(file)) {
    if (FRAMEWORK_MODULE.test(specifier)) {
      violations.push({
        path,
        line: lineOf(node, file),
        rule: 'shared-imports-framework',
        message: `a shared file imports ${specifier}; only the edge (the handlers, the mappers, the views, the assembly) may use the framework`,
      });
    }
  }
  function visit(node) {
    if (FUNCTION_KINDS.has(node.kind)) {
      const found = [];
      for (const parameter of node.parameters ?? []) {
        const name = parameter.name.getText(file);
        if (parameter.type?.kind === SyntaxKind.AnyKeyword) found.push(`takes ${name}: any`);
        for (const type of frameworkTypesIn(parameter.type)) found.push(`takes ${name}: ${type}`);
      }
      for (const type of frameworkTypesIn(node.type)) found.push(`returns ${type}`);
      if (found.length > 0) {
        violations.push({
          path,
          line: lineOf(node, file),
          rule: 'shared-signature-framework',
          message: `${functionName(node, file)} ${found.join(', ')}; a shared function takes the typed dependencies and the values a mapper took out, and returns values or an EndpointResponse`,
        });
      }
    }
    node.forEachChild(visit);
  }
  file.forEachChild(visit);
  return violations;
}

/** The violations of a mapper: the values it imports and the errors it throws. */
function lintMapper(path, file) {
  const violations = [];
  for (const { node, specifier, typeOnly } of moduleReferences(file)) {
    if (!typeOnly) {
      violations.push({
        path,
        line: lineOf(node, file),
        rule: 'mapper-imports-value',
        message: `a mapper imports a value from ${specifier}; it only takes the values out of the request, so it imports types only (import type)`,
      });
    }
  }
  function visit(node) {
    if (node.kind === SyntaxKind.ThrowStatement) {
      violations.push({
        path,
        line: lineOf(node, file),
        rule: 'mapper-throws',
        message: 'a mapper throws; it returns the values it took out (null for one it could not read), and the steps validate them',
      });
    }
    node.forEachChild(visit);
  }
  file.forEachChild(visit);
  return violations;
}

/** The property of an object literal with a plain name. */
function propertyOf(object, name) {
  return object.properties.find((property) => property.kind === SyntaxKind.PropertyAssignment && property.name.kind === SyntaxKind.Identifier && property.name.text === name);
}

/**
 * The path and the step ids of the defineEndpoint() call of an endpoint.ts,
 * with the line of its steps; undefined when the file calls none. Hono lists
 * the ids, Next.js objects with an id.
 */
function readEndpoint(file) {
  let endpoint;
  function visit(node) {
    if (endpoint !== undefined) return;
    if (
      node.kind === SyntaxKind.CallExpression
      && node.expression.kind === SyntaxKind.Identifier
      && node.expression.text === 'defineEndpoint'
      && node.arguments[0]?.kind === SyntaxKind.ObjectLiteralExpression
    ) {
      const path = propertyOf(node.arguments[0], 'path')?.initializer;
      const steps = propertyOf(node.arguments[0], 'steps');
      if (path?.kind !== SyntaxKind.StringLiteral || steps?.initializer.kind !== SyntaxKind.ArrayLiteralExpression) return;
      const ids = steps.initializer.elements.map((element) => {
        if (element.kind === SyntaxKind.StringLiteral) return element.text;
        const id = element.kind === SyntaxKind.ObjectLiteralExpression ? propertyOf(element, 'id')?.initializer : undefined;
        return id?.kind === SyntaxKind.StringLiteral ? id.text : '?';
      });
      endpoint = { path: path.text, ids, line: lineOf(steps, file) };
      return;
    }
    node.forEachChild(visit);
  }
  file.forEachChild(visit);
  return endpoint;
}

/** The violations of the endpoints both trees serve with different steps, reported at the Next.js endpoint.ts. */
function compareEndpoints(endpoints) {
  const hono = new Map(endpoints.filter(({ tree }) => tree === 'hono').map((endpoint) => [endpoint.path, endpoint]));
  const violations = [];
  for (const endpoint of endpoints.filter(({ tree }) => tree === 'nextjs')) {
    const other = hono.get(endpoint.path);
    if (other === undefined || other.ids.join('\n') === endpoint.ids.join('\n')) continue;
    let at = 0;
    while (endpoint.ids[at] === other.ids[at]) at += 1;
    violations.push({
      path: endpoint.file,
      line: endpoint.line,
      rule: 'steps-differ',
      message: `the steps of ${endpoint.path} differ from ${other.file} from step ${at + 1} (${endpoint.ids[at] ?? 'none'} here, ${other.ids[at] ?? 'none'} there); run the same steps in the same order`,
    });
  }
  return violations;
}

/** A source with the .js of its relative module specifiers removed. */
function withoutJsExtensions(source) {
  return source.replace(JS_EXTENSION, (_, quote, specifier) => `${quote}${specifier}${quote}`);
}

/** The violations of the shared files and mappers whose copies in the two trees differ, reported at the Next.js copy. */
function compareSharedFiles(files) {
  const byPath = new Map(files.map((file) => [file.path, file]));
  const violations = [];
  for (const file of files) {
    if (file.tree !== 'hono' || file.layer === 'edge') continue;
    const copy = byPath.get(file.counterpart);
    if (copy === undefined || copy.layer === 'edge') continue;
    const lines = withoutJsExtensions(file.source).split('\n');
    const copyLines = withoutJsExtensions(copy.source).split('\n');
    const index = copyLines.findIndex((line, position) => line !== lines[position]);
    if (index === -1 && copyLines.length === lines.length) continue;
    violations.push({
      path: copy.path,
      line: (index === -1 ? copyLines.length : index) + 1,
      rule: 'shared-file-differs',
      message: `differs from ${file.path} from this line (the .js of relative imports aside); both trees run one content`,
    });
  }
  return violations;
}

/**
 * Every violation of the sources ({ path, source }, paths from the
 * repository root), before the allowlist: [{ path, line, rule, message }].
 * The files are parsed together in one compiler snapshot.
 */
export function collectViolations(sources, repositoryRoot = REPOSITORY_ROOT) {
  const files = sources.flatMap(({ path, source }) => {
    const layer = layerOf(path, source);
    return layer === undefined ? [] : [{ path, source, ...layer }];
  });
  if (files.length === 0) return [];
  const configPath = join(repositoryRoot, '.github', 'scripts', 'tsconfig.layers.json');
  const virtual = new Map(files.map(({ path, source }) => [resolve(repositoryRoot, path), source]));
  virtual.set(configPath, JSON.stringify({
    compilerOptions: { noLib: true, noResolve: true, types: [], jsx: 'preserve', target: 'esnext' },
    files: files.map(({ path }) => resolve(repositoryRoot, path)),
  }));
  const api = new API({
    cwd: repositoryRoot,
    fs: {
      readFile: (path) => virtual.get(path),
      fileExists: (path) => virtual.has(path) ? true : undefined,
    },
  });
  try {
    const project = api.updateSnapshot({ openProjects: [configPath] }).getProject(configPath);
    if (project === undefined) throw new Error('The layer lint could not open its virtual TypeScript project');
    const violations = [];
    const endpoints = [];
    for (const { path, tree, layer } of files) {
      const file = project.program.getSourceFile(resolve(repositoryRoot, path));
      if (file === undefined) throw new Error(`The layer lint could not parse ${path}`);
      if (layer === 'shared') violations.push(...lintShared(path, file));
      if (layer === 'mapper') violations.push(...lintMapper(path, file));
      if (posix.basename(path) === 'endpoint.ts') {
        const endpoint = readEndpoint(file);
        if (endpoint !== undefined) endpoints.push({ ...endpoint, tree, file: path });
      }
    }
    violations.push(...compareEndpoints(endpoints), ...compareSharedFiles(files));
    return violations;
  } finally {
    api.close();
  }
}

/** The line of a rule in the text of the allowlist, or of a path in its list, from 1. */
function entryLine(text, rule, path) {
  const ruleAt = text.indexOf(JSON.stringify(rule));
  const at = ruleAt === -1 || path === undefined ? ruleAt : text.indexOf(JSON.stringify(path), ruleAt);
  return at === -1 ? 1 : text.slice(0, at).split('\n').length;
}

/**
 * The violations left after the allowlist ({ rule: [path, …] }, its text for
 * the lines): those of a listed file and rule are dropped, and an entry with
 * no violation left, or a rule this lint does not know, is one.
 */
export function applyAllowlist(violations, allowlist, text = JSON.stringify(allowlist, null, 2)) {
  const key = (rule, path) => `${rule}\n${path}`;
  const listed = new Set(Object.entries(allowlist).flatMap(([rule, paths]) => paths.map((path) => key(rule, path))));
  const found = new Set(violations.map(({ rule, path }) => key(rule, path)));
  const result = violations.filter(({ rule, path }) => !listed.has(key(rule, path)));
  for (const [rule, paths] of Object.entries(allowlist)) {
    if (!RULES.includes(rule)) {
      result.push({ path: ALLOWLIST_PATH, line: entryLine(text, rule), rule: 'allowlist-unknown-rule', message: `${rule} is not a rule of lint-layers.mjs` });
      continue;
    }
    for (const path of paths) {
      if (found.has(key(rule, path))) continue;
      result.push({
        path: ALLOWLIST_PATH,
        line: entryLine(text, rule, path),
        rule: 'allowlist-stale',
        message: `${path} keeps to ${rule} now (or is gone); remove it from the list`,
      });
    }
  }
  return result;
}

/** The violations of the sources after the allowlist. */
export function lintSources(sources, allowlist = {}, repositoryRoot = REPOSITORY_ROOT) {
  return applyAllowlist(collectViolations(sources, repositoryRoot), allowlist);
}

/** The TypeScript files of a directory in a stable order, the hidden directories (.well-known) included. */
function sourceFiles(directory) {
  return readdirSync(directory).sort().flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return entry === 'node_modules' ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry) ? [path] : [];
  });
}

/** The sources of the two trees under repositoryRoot, paths from that root. */
export function repositorySources(repositoryRoot) {
  return [HONO_ROOT, NEXTJS_ROOT].flatMap((root) => {
    const directory = join(repositoryRoot, root);
    if (!existsSync(directory)) return [];
    return sourceFiles(directory).map((file) => ({
      path: relative(repositoryRoot, file).split('\\').join('/'),
      source: readFileSync(file, 'utf8'),
    }));
  });
}

/** The allowlist of a repository and its text. */
export function readAllowlist(repositoryRoot) {
  const text = readFileSync(join(repositoryRoot, ALLOWLIST_PATH), 'utf8');
  return { allowlist: JSON.parse(text), text };
}

/** The layer violations of a repository after its allowlist. */
export function lintRepository(repositoryRoot) {
  const { allowlist, text } = readAllowlist(repositoryRoot);
  return applyAllowlist(collectViolations(repositorySources(repositoryRoot), repositoryRoot), allowlist, text);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const violations = lintRepository(REPOSITORY_ROOT);
  for (const violation of violations) {
    console.error(`${violation.path}:${violation.line}: ${violation.rule}: ${violation.message}`);
  }
  if (violations.length > 0) {
    console.error(`\n${violations.length} layer violation(s).`);
    process.exitCode = 1;
  } else {
    const remaining = new Set(Object.values(readAllowlist(REPOSITORY_ROOT).allowlist).flat()).size;
    console.log(`Layers verified (${remaining} file(s) still on ${ALLOWLIST_PATH}).`);
  }
}
