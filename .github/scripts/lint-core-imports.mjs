/**
 * Keep core a set of files that can be copied as they are.
 *
 * core sits in the Hono app, at apps/hono/src/oidc-provider/core/. Its sources,
 * the tests left out, are copied into the code `maronn-oidc generate` writes
 * (docs/plan-generate-core.md), where the tsconfig of the user checks them. A
 * file of core therefore reaches nothing the copy does not carry:
 *
 *   - it imports only the files of core that are copied, by relative
 *     specifiers (`core-import-outside`). A package or a Node module
 *     (`node:crypto`) would have to be installed and typed in the project of
 *     the user, and a test file is not copied
 *   - it holds no `/// <reference ...>` directive (`core-reference`): the
 *     types or the files it names are not in the project of the user either
 *
 * The Next.js app runs the same core: apps/nextjs/src/app/_oidc-provider/core/
 * holds only index.ts, which re-exports apps/hono/src/oidc-provider/core
 * (`core-reexport`), and the CLI writes the files of core in its place. So:
 *
 *   - an import or re-export of core names the file without an extension
 *     (`core-import-extension`): Turbopack, which builds the Next.js app, does
 *     not resolve `./x.js` to `x.ts`. The CLI gives the imports the .js the
 *     Hono, Express and Fastify outputs need
 *   - the `import('…')` of a type names the file with .js
 *     (`core-import-type-extension`): the CLI leaves it as it is in every
 *     output, the outputs of Hono, Express and Fastify may be compiled with
 *     NodeNext, which needs the extension, and a type is erased before
 *     Turbopack resolves anything
 *
 * Test files (`*.test.ts`, `test-helpers.ts`) are not copied and are not
 * checked.
 *
 * experimental and google-login are published on npm without core, so they do
 * not use it: a file of packages/experimental/src or packages/google-login/src,
 * the tests included, names neither the package @maronn-openid-connect/core
 * (published up to 0.14.1) nor a path into core (`core-dependency`).
 * experimental holds the copies of the functions of core it uses
 * (packages/experimental/src/internal/).
 *
 * Usage: node .github/scripts/lint-core-imports.mjs (pnpm run lint)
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

/** The sources of core, which are copied into the generated code. */
export const CORE_ROOT = 'apps/hono/src/oidc-provider/core';

/** The directory of the Next.js app that re-exports core, and that the CLI fills with the files of core. */
export const NEXTJS_CORE = 'apps/nextjs/src/app/_oidc-provider/core';

/** The name of the package core was published as, up to 0.14.1. */
export const CORE_PACKAGE = '@maronn-openid-connect/core';

/** The sources of the packages that do not use core. */
export const CORE_FREE_ROOTS = ['packages/experimental/src', 'packages/google-login/src'];

/** Whether a path is in the sources of a package that does not use core. */
function isCoreFree(path) {
  return CORE_FREE_ROOTS.some((root) => path.startsWith(`${root}/`));
}

/** Whether a path is a test file or a test fixture, which is not copied. */
export function isTestFile(path) {
  return /\.test\.[cm]?[jt]sx?$/.test(path) || /(^|\/)test-helpers\.ts$/.test(path);
}

/** Whether a path is a TypeScript source (not a declaration file). */
function isSource(path) {
  return /\.[cm]?tsx?$/.test(path) && !/\.d\.[cm]?ts$/.test(path);
}

/**
 * The module specifiers of a parsed file, with the node each one is read
 * from: import and re-export declarations, `import x = require()`, dynamic
 * `import()`, `require()` and the `import('…')` of a type. A dynamic import
 * whose specifier is not a string literal has the text of its argument.
 */
export function moduleSpecifiersOf(file) {
  const specifiers = [];
  const literal = (node) => (node !== undefined && (node.kind === SyntaxKind.StringLiteral || node.kind === SyntaxKind.NoSubstitutionTemplateLiteral) ? node.text : undefined);
  const visit = (node) => {
    if (node.kind === SyntaxKind.ImportDeclaration || (node.kind === SyntaxKind.ExportDeclaration && node.moduleSpecifier !== undefined)) {
      specifiers.push({ node, specifier: literal(node.moduleSpecifier) ?? node.moduleSpecifier.getText(file) });
    } else if (node.kind === SyntaxKind.ImportEqualsDeclaration && node.moduleReference?.kind === SyntaxKind.ExternalModuleReference) {
      specifiers.push({ node, specifier: literal(node.moduleReference.expression) ?? node.moduleReference.expression.getText(file) });
    } else if (node.kind === SyntaxKind.CallExpression && (node.expression.kind === SyntaxKind.ImportKeyword || (node.expression.kind === SyntaxKind.Identifier && node.expression.text === 'require'))) {
      const argument = node.arguments[0];
      specifiers.push({ node, specifier: literal(argument) ?? argument?.getText(file) ?? '' });
    } else if (node.kind === SyntaxKind.ImportType) {
      const argument = node.argument?.literal;
      if (argument !== undefined) specifiers.push({ node, specifier: literal(argument) ?? argument.getText(file) });
    }
    node.forEachChild(visit);
  };
  visit(file);
  return specifiers;
}

/**
 * The file of core a relative specifier of a file of core names, by its
 * repository path: `./jwt` and `./jwt.js` are `jwt.ts`. Undefined when the
 * specifier is not relative, leaves core or names no file that is copied.
 */
export function coreTargetOf(path, specifier, copied) {
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) return undefined;
  const target = posix.normalize(posix.join(posix.dirname(path), specifier));
  if (!target.startsWith(`${CORE_ROOT}/`)) return undefined;
  const stem = target.replace(/\.[cm]?js$/, '');
  const candidates = [`${stem}.ts`, `${stem}.tsx`, `${stem}.mts`, target];
  return candidates.find((candidate) => copied.has(candidate));
}

/** Whether a module specifier names a file with its extension (`./jwt.js`). */
function hasExtension(specifier) {
  return /\.[cm]?[jt]sx?$/.test(specifier);
}

/**
 * Whether a module specifier of a file names core: the package core was
 * published as, a subpath of it, or a relative path into core (in the Hono
 * app or the directory of the Next.js app that re-exports it).
 */
export function namesCore(path, specifier) {
  if (specifier === CORE_PACKAGE || specifier.startsWith(`${CORE_PACKAGE}/`)) return true;
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) return false;
  const target = posix.normalize(posix.join(posix.dirname(path), specifier));
  return [CORE_ROOT, NEXTJS_CORE].some((root) => target === root || target.startsWith(`${root}/`));
}

/**
 * The violations of the files of core and of the packages that do not use
 * core ({ path, source }, with repository paths), parsed together in one
 * compiler snapshot. Every file of core is passed, so that the files a
 * relative import may name are known; the tests of core are not checked and
 * may not be named. The tests of the packages that do not use core are
 * checked.
 */
export function lintSources(sources, repositoryRoot = REPOSITORY_ROOT) {
  const coreInputs = sources.filter(({ path }) => path.startsWith(`${CORE_ROOT}/`) && isSource(path) && !isTestFile(path));
  const coreFreeInputs = sources.filter(({ path }) => isCoreFree(path) && isSource(path));
  const inputs = [...coreInputs, ...coreFreeInputs];
  if (inputs.length === 0) return [];
  const copied = new Set(coreInputs.map(({ path }) => path));
  const configPath = join(repositoryRoot, '.github', 'scripts', 'tsconfig.core-imports.json');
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
    if (project === undefined) throw new Error('The core import lint could not open its virtual TypeScript project');
    const violations = [];
    const parse = (path) => {
      const file = project.program.getSourceFile(resolve(repositoryRoot, path));
      if (file === undefined) throw new Error(`The core import lint could not parse ${path}`);
      return { file, lineOf: (node) => file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1 };
    };
    for (const { path } of coreFreeInputs) {
      const { file, lineOf } = parse(path);
      for (const { node, specifier } of moduleSpecifiersOf(file)) {
        if (!namesCore(path, specifier)) continue;
        violations.push({
          path,
          line: lineOf(node),
          rule: 'core-dependency',
          message: `imports '${specifier}': experimental and google-login are published without core and do not use it; experimental holds the copies of the functions of core it uses in packages/experimental/src/internal/`,
        });
      }
    }
    for (const { path, source } of coreInputs) {
      const { file, lineOf } = parse(path);
      for (const { node, specifier } of moduleSpecifiersOf(file)) {
        if (coreTargetOf(path, specifier, copied) === undefined) {
          violations.push({
            path,
            line: lineOf(node),
            rule: 'core-import-outside',
            message: `imports '${specifier}': a file of core imports only the files of ${CORE_ROOT} that are copied with it (no test file), by a relative specifier, because the copy in the generated code carries nothing else`,
          });
        } else if (node.kind === SyntaxKind.ImportType ? !/\.js$/.test(specifier) : hasExtension(specifier)) {
          violations.push(node.kind === SyntaxKind.ImportType
            ? {
                path,
                line: lineOf(node),
                rule: 'core-import-type-extension',
                message: `names '${specifier}' in the import() of a type: write the .js file ('${specifier.replace(/\.[cm]?[jt]sx?$/, '')}.js'). The CLI leaves the import() of a type as it is, and the outputs of Hono, Express and Fastify may be compiled with NodeNext, which needs the extension`,
              }
            : {
                path,
                line: lineOf(node),
                rule: 'core-import-extension',
                message: `imports '${specifier}': core imports its files without an extension ('${specifier.replace(/\.[cm]?[jt]sx?$/, '')}'), because the Next.js app builds core through ${NEXTJS_CORE}/index.ts and Turbopack does not resolve ./x.js to x.ts. The CLI adds the .js in the outputs of Hono, Express and Fastify`,
              });
        }
      }
      source.split('\n').forEach((text, index) => {
        if (/^\s*\/\/\/\s*<reference\b/.test(text)) {
          violations.push({
            path,
            line: index + 1,
            rule: 'core-reference',
            message: `holds ${text.trim()}: the copy of core in the generated code is checked by the tsconfig of the user, which has neither the types nor the files it names`,
          });
        }
      });
    }
    return violations;
  } finally {
    api.close();
  }
}

/** The TypeScript source files of a directory in a stable order. */
function sourceFiles(directory) {
  return readdirSync(directory).sort().flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return entry === 'node_modules' ? [] : sourceFiles(path);
    return isSource(entry) ? [path] : [];
  });
}

/**
 * The violations of the directory of the Next.js app that re-exports core:
 * the paths of its files (repository paths, the tests left out) and the text
 * of its index.ts. It holds only index.ts, and index.ts only re-exports core
 * (`export * from '<the relative path of apps/hono/src/oidc-provider/core>'`),
 * since the CLI writes the files of core in its place.
 */
export function lintNextjsCore(paths, index) {
  const violations = [];
  const message = `${NEXTJS_CORE}/ holds only index.ts, which re-exports the core of the Hono app (export * from '${posix.relative(NEXTJS_CORE, CORE_ROOT)}'): the CLI writes the files of ${CORE_ROOT} in its place, so a file of its own would not reach the generated code`;
  for (const path of paths) {
    if (path !== `${NEXTJS_CORE}/index.ts`) violations.push({ path, line: 1, rule: 'core-reexport', message });
  }
  const code = (index ?? '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').trim();
  const reexport = /^export \* from '([^']+)';$/.exec(code);
  const target = reexport === null ? undefined : posix.normalize(posix.join(NEXTJS_CORE, reexport[1] ?? ''));
  if (target !== CORE_ROOT) violations.push({ path: `${NEXTJS_CORE}/index.ts`, line: 1, rule: 'core-reexport', message });
  return violations;
}

/** The violations of core, of the Next.js re-export of it and of the packages that do not use core in a repository. */
export function lintRepository(repositoryRoot = REPOSITORY_ROOT) {
  const sources = [CORE_ROOT, ...CORE_FREE_ROOTS].flatMap((root) => {
    const directory = join(repositoryRoot, root);
    if (!existsSync(directory)) return [];
    return sourceFiles(directory).map((file) => ({
      path: `${root}/${relative(directory, file).split('\\').join('/')}`,
      source: readFileSync(file, 'utf8'),
    }));
  });
  if (!existsSync(join(repositoryRoot, CORE_ROOT))) {
    throw new Error(`The core import lint found no core at ${CORE_ROOT}: move CORE_ROOT with it`);
  }
  const nextjs = join(repositoryRoot, NEXTJS_CORE);
  const nextjsFiles = existsSync(nextjs)
    ? sourceFiles(nextjs).map((file) => `${NEXTJS_CORE}/${relative(nextjs, file).split('\\').join('/')}`).filter((path) => !isTestFile(path))
    : [];
  const index = join(nextjs, 'index.ts');
  return [
    ...lintSources(sources, repositoryRoot),
    ...lintNextjsCore(nextjsFiles, existsSync(index) ? readFileSync(index, 'utf8') : undefined),
  ];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const violations = lintRepository(REPOSITORY_ROOT);
  for (const violation of violations) {
    console.error(`${violation.path}:${violation.line}: ${violation.rule}: ${violation.message}`);
  }
  if (violations.length > 0) {
    console.error(`\n${violations.length} core import violation(s).`);
    process.exitCode = 1;
  } else {
    console.log('Core imports verified.');
  }
}
