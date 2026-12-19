/**
 * Keep core a set of files that can be copied as they are.
 *
 * The sources of packages/core/src, the tests left out, are copied into the
 * code `maronn-oidc generate` writes (docs/plan-generate-core.md), where the
 * tsconfig of the user checks them. A file of core therefore reaches nothing
 * the copy does not carry:
 *
 *   - it imports only the files of packages/core/src that are copied, by
 *     relative specifiers (`core-import-outside`). A package or a Node module
 *     (`node:crypto`) would have to be installed and typed in the project of
 *     the user, and a test file is not copied
 *   - it holds no `/// <reference ...>` directive (`core-reference`): the
 *     types or the files it names are not in the project of the user either
 *
 * Test files (`*.test.ts`, `test-helpers.ts`) are not copied and are not
 * checked.
 *
 * experimental and google-login are published on npm without core, so they do
 * not use it: a file of packages/experimental/src or packages/google-login/src,
 * the tests included, names neither the package @maronn-openid-connect/core
 * nor a path into packages/core (`core-dependency`). experimental holds the
 * copies of the functions of core it uses (packages/experimental/src/internal/).
 *
 * Usage: node .github/scripts/lint-core-imports.mjs (pnpm run lint)
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(new URL('../../packages/map-analysis/package.json', import.meta.url));
const { API } = await import(pathToFileURL(require.resolve('typescript/unstable/sync')).href);
const { SyntaxKind } = await import(pathToFileURL(require.resolve('typescript/unstable/ast')).href);
const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The sources of core, which are copied into the generated code. */
export const CORE_ROOT = 'packages/core/src';

/** The name of the package of core. */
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
 * repository path: `./jwt.js` is `jwt.ts` (core resolves by NodeNext, so it
 * writes the extension of the emitted file). Undefined when the specifier is
 * not relative, leaves packages/core/src or names no file that is copied.
 */
export function coreTargetOf(path, specifier, copied) {
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) return undefined;
  const target = posix.normalize(posix.join(posix.dirname(path), specifier));
  if (!target.startsWith(`${CORE_ROOT}/`)) return undefined;
  const candidates = [target.replace(/\.js$/, '.ts'), target.replace(/\.js$/, '.tsx'), target.replace(/\.mjs$/, '.mts'), target];
  return candidates.find((candidate) => copied.has(candidate));
}

/**
 * Whether a module specifier of a file names core: the package of core, a
 * subpath of it, or a relative path into packages/core.
 */
export function namesCore(path, specifier) {
  if (specifier === CORE_PACKAGE || specifier.startsWith(`${CORE_PACKAGE}/`)) return true;
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) return false;
  const target = posix.normalize(posix.join(posix.dirname(path), specifier));
  return target === 'packages/core' || target.startsWith('packages/core/');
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
      readFile: (path) => virtual.get(path),
      fileExists: (path) => (virtual.has(path) ? true : undefined),
    },
  });
  try {
    const snapshot = api.updateSnapshot({ openProjects: [configPath] });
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
        if (coreTargetOf(path, specifier, copied) !== undefined) continue;
        violations.push({
          path,
          line: lineOf(node),
          rule: 'core-import-outside',
          message: `imports '${specifier}': a file of core imports only the files of ${CORE_ROOT} that are copied with it (no test file), by a relative specifier, because the copy in the generated code carries nothing else`,
        });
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

/** The violations of packages/core/src and of the packages that do not use core in a repository. */
export function lintRepository(repositoryRoot = REPOSITORY_ROOT) {
  const sources = [CORE_ROOT, ...CORE_FREE_ROOTS].flatMap((root) => {
    const directory = join(repositoryRoot, root);
    if (!existsSync(directory)) return [];
    return sourceFiles(directory).map((file) => ({
      path: `${root}/${relative(directory, file).split('\\').join('/')}`,
      source: readFileSync(file, 'utf8'),
    }));
  });
  return lintSources(sources, repositoryRoot);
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
