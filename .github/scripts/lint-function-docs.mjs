/**
 * The documentation every function of the provider carries, so that
 * `maronn-oidc explain` and the provider map can say what each one does.
 *
 * The function catalog (packages/cli/src/extract/functions.ts) reads a
 * function's role from its entry of the comments file (comments.json: the
 * entry whose id is `root:module#name`, packages/cli/src/extract/comments.ts),
 * where the text its JSDoc would hold is written, and the functions a step
 * calls from the step's source. Both
 * only work while the code keeps to these rules:
 *
 *   - every top-level function declaration the catalog reads (`function` or
 *     `export function` at the start of a line: a Route Handler of Next.js
 *     and a React component included, a default export not) has an entry
 *     in the comments file, whose first line is text, not a tag
 *     (`function-doc`). The map shows every function the catalog reads, so
 *     none may be left without a description of what it does
 *   - that first line does not number the function as a step of a pipeline
 *     ("ステップ 1:", "Step 2:"): the order of the steps lives in the step
 *     meta and the endpoint.ts, and a function is called from several
 *     pipelines (`summary-numbering`)
 *   - a specification is named with `@spec` tags, not as a line of the text
 *     that holds nothing else (`spec-tag`)
 *   - the `calls` of a step meta (step({...})) lists only what the source does
 *     not show as a call of a function: a method of a resolver or a store
 *     (`consentResolver.recordConsent`). A bare function name is read from the
 *     source and must not be listed (`step-calls`)
 *
 * Test files are not checked. The comments file is read with the built CLI:
 * run `pnpm run build` first (CI does).
 *
 * Usage: node .github/scripts/lint-function-docs.mjs (pnpm run lint)
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, posix, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** The roots whose functions the catalog reads (the libraries and the extracted apps; core is in apps/hono/src/oidc-provider/core). */
export const FUNCTION_ROOTS = [
  'packages/experimental/src',
  'packages/google-login/src',
  'apps/hono/src/oidc-provider',
  'apps/hono/src/web',
  'apps/nextjs/src/app',
];

const SPEC_REFERENCE =
  /(?:OIDC (?:Core|Discovery|Session|Registration|Front-Channel Logout|Back-Channel Logout) 1\.0|OpenID Connect [A-Za-z -]+? 1\.0|RP-Initiated Logout 1\.0|CIBA Core 1\.0|OAuth 2\.[01](?: (?:Multiple Response Type Encoding Practices|Form Post Response Mode|Token Exchange|Device Authorization Grant|Security BCP))?|RFC ?\d{4}|JARM|ID-JAG draft|WAG draft-02|FAPI [\d.]+)(?:\s*(?:§|Section\s+|Sec\.\s*)\s*\d+(?:\.\d+)*(?:\s*\/\s*(?:§\s*|Section\s+)?\d+(?:\.\d+)*)*)?/g;

/**
 * A top-level function declaration, as the catalog reads it: at the start of a
 * line, exported or not.
 */
const FUNCTION_DECLARATION = /^(?:export\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/gm;

/** Whether a path is a test (or a helper of the tests), which the lint does not check. */
function isTestFile(path) {
  return /\.test\.[cm]?[jt]sx?$/.test(path) || /(^|\/)test-helpers\.ts$/.test(path);
}

/**
 * Whether the character at an offset is code: not inside a comment or a
 * string, so a line of a comment that starts with `function` is not taken for
 * a declaration. Reads the source the way the catalog does (codeOf of
 * packages/cli/src/extract/meta.ts): a template literal counts as code.
 */
export function isCode(source, offset) {
  let quote;
  for (let index = 0; index < offset; index += 1) {
    const char = source[index];
    if (quote !== undefined) {
      if (char === '\\') index += 1;
      else if (char === quote) quote = undefined;
      continue;
    }
    if (char === "'" || char === '"') {
      quote = char;
      continue;
    }
    if (char === '/' && source[index + 1] === '/') {
      const end = source.indexOf('\n', index);
      if (end === -1 || end >= offset) return false;
      index = end;
      continue;
    }
    if (char === '/' && source[index + 1] === '*') {
      const end = source.indexOf('*/', index + 2);
      if (end === -1 || end + 2 > offset) return false;
      index = end + 1;
    }
  }
  return quote === undefined;
}

/** A line of a JSDoc that names specifications and nothing else. */
export function isSpecOnlyLine(text) {
  const line = text.trim().replace(/^[（(]|[)）]$/g, '').trim();
  if (line === '') return false;
  const rest = line.replace(SPEC_REFERENCE, '').replace(/[\s/,、;]|and|および/g, '');
  return rest === '' && new RegExp(SPEC_REFERENCE.source).test(line);
}

/** The text lines of the words of a declaration (before the first tag). */
function textLinesOf(section) {
  const text = [];
  for (const line of section.split('\n')) {
    if (/^@[a-zA-Z]+/.test(line)) break;
    text.push(line);
  }
  return text;
}

/** The 1-based line of an offset. */
function lineOf(source, index) {
  return source.slice(0, index).split('\n').length;
}

/**
 * The violations of one source file (path relative to the repository).
 * `docs` holds the words the comments file has for the declarations of the
 * file, by name (CommentFile of packages/cli/src/extract/comments.ts); a
 * file without any has none. `file` is what the ids of the comments file name
 * the file by (`core:access-token.ts`).
 */
export function* lintSource({ path, source, docs = new Map(), file = '<root>:<module>' }) {
  if (isTestFile(path)) return;
  const checked = new Set();
  for (const match of source.matchAll(FUNCTION_DECLARATION)) {
    const name = match[1];
    if (!isCode(source, match.index)) continue;
    // The signatures of an overload set share one entry.
    if (checked.has(name)) continue;
    checked.add(name);
    const line = lineOf(source, match.index);
    const section = docs.get(name);
    if (section === undefined || section.trim() === '') {
      yield { path, line, rule: 'function-doc', message: `${name}() has no words in the comments file: add the entry { "id": "${file}#${name}", "ja": "…" } to comments.json, with one line that says what it does (its behavior: what it returns, writes or throws)` };
      continue;
    }
    const text = textLinesOf(section);
    const summary = text.find((candidate) => candidate.trim() !== '');
    if (summary === undefined) {
      yield { path, line, rule: 'function-doc', message: `the words of ${name}() (${file}#${name}) start with a tag: say what it does on the first line` };
      continue;
    }
    if (/^(?:.*?\s)?(?:ステップ\s*\d*|Step \d+)\s*[:：]/.test(summary)) {
      yield { path, line, rule: 'summary-numbering', message: `the summary of ${name}() numbers it as a step ("${summary.slice(0, 30)}…"): the order lives in the step meta` };
    }
    for (const candidate of text) {
      if (isSpecOnlyLine(candidate)) {
        yield { path, line, rule: 'spec-tag', message: `the words of ${name}() (${file}#${name}) name a specification on a line of its own ("${candidate.trim()}"): write it as @spec ${candidate.trim()}` };
      }
    }
  }
  if (/(^|\/)steps\/[^/]+\.tsx?$/.test(path)) {
    const meta = /\bstep\(\s*\{[\s\S]*?\n\}\)/.exec(source);
    const calls = meta && /\bcalls:\s*\[([^\]]*)\]/.exec(meta[0]);
    if (calls) {
      for (const entry of calls[1].match(/'[^']*'/g) ?? []) {
        const name = entry.slice(1, -1);
        if (!name.includes('.')) {
          yield { path, line: lineOf(source, meta.index + calls.index), rule: 'step-calls', message: `calls lists "${name}", a function the source shows: it is read from the source, so leave it out (calls is for methods of a resolver or a store, like 'consentResolver.recordConsent')` };
        }
      }
    }
  }
}

/** The .ts and .tsx files under a directory, node_modules left out, in a stable order. */
function listSourceFiles(directory) {
  return readdirSync(directory)
    .sort()
    .flatMap((entry) => {
      const path = join(directory, entry);
      if (statSync(path).isDirectory()) return entry === 'node_modules' ? [] : listSourceFiles(path);
      return /\.tsx?$/.test(entry) ? [path] : [];
    });
}

/**
 * What the comments file says of each source file of the repository, by the
 * path of the source file (relative to the repository): the words of its
 * declarations by name (`docs`), and what the ids name the file by (`file`).
 * Read with the built CLI, which knows where extract.json puts the comments
 * file, which root holds a file, and which file takes the words of its twin.
 */
export async function readSections(repositoryRoot) {
  const cli = join(repositoryRoot, 'packages/cli');
  if (!existsSync(join(cli, 'dist/extract/comments.js'))) throw new Error('packages/cli is not built: run pnpm run build first');
  const { readExtractionDefinition, readRootComments } = await import(pathToFileURL(join(cli, 'dist/extract/templates.js')).href);
  const definition = readExtractionDefinition(cli);
  // The libraries first: a file under the directory of a library inside a source (core) is the library's.
  const roots = [...Object.entries(definition.libraries ?? {}), ...Object.entries(definition.sources)].map(([name, root]) => ({ name, directory: posix.join('packages/cli', root.directory) }));
  const comments = readRootComments(definition, cli);
  return {
    docsOf(path) {
      for (const root of roots) {
        if (!path.startsWith(`${root.directory}/`)) continue;
        const docs = comments.get(root.name)?.get(path.slice(root.directory.length + 1))?.docs;
        if (docs !== undefined) return docs;
      }
      return undefined;
    },
    fileOf(path) {
      const root = roots.find((candidate) => path.startsWith(`${candidate.directory}/`));
      return root === undefined ? undefined : `${root.name}:${path.slice(root.directory.length + 1)}`;
    },
  };
}

/** The violations of every source file of the catalog roots of a repository; `sections` is what readSections gives. */
export function lintRepository(repositoryRoot, sections = { docsOf: () => undefined, fileOf: () => undefined }) {
  const violations = [];
  for (const root of FUNCTION_ROOTS) {
    const directory = join(repositoryRoot, root);
    if (!existsSync(directory)) continue;
    for (const file of listSourceFiles(directory)) {
      const path = `${root}/${relative(directory, file).split('\\').join('/')}`;
      violations.push(...lintSource({ path, source: readFileSync(file, 'utf8'), docs: sections.docsOf(path), file: sections.fileOf(path) }));
    }
  }
  return violations;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const violations = lintRepository(repositoryRoot, await readSections(repositoryRoot));
  for (const violation of violations) {
    console.error(`${violation.path}:${violation.line}: ${violation.rule}: ${violation.message}`);
  }
  if (violations.length > 0) {
    console.error(`\n${violations.length} function documentation violation(s).`);
    process.exitCode = 1;
  } else {
    console.log('Function documentation verified.');
  }
}
