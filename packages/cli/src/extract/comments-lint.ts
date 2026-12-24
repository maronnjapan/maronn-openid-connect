/**
 * The rules that keep the comments of the provider's code in the comments
 * file (comments.ts), checked by `pnpm run lint`
 * (.github/scripts/lint-comments.mjs).
 *
 *   - the code holds no comment (`no-comment`), but for the marker of a step
 *     (`// [id] Label — Spec`), a note marker (`// [^id]`), both alone on
 *     their line, and a directive for a tool (`// eslint-disable-next-line`,
 *     `// @ts-expect-error`, a JSX pragma, a magic comment of a bundler)
 *   - a note marker names a note the comments file has (`note-undefined`),
 *     and the comments file has no note that no marker names (`note-unused`)
 *   - the comments file is an array of entries that can be read
 *     (`comments-invalid`, `entry-invalid`, `id-invalid`, `words-missing`),
 *     each id once (`id-twice`), a note on one line (`note-lines`)
 *   - the entry of a declaration names a file of the sources or the
 *     libraries, by the root that holds it (`comment-orphan`), and something
 *     that file declares, a function, a constant, a type, or a member of a
 *     type as `Type.member` (`comment-unknown`)
 *   - a declaration of a file of a twin directory keeps no entry that says
 *     what the entry of its twin says (`comment-same-as-twin`)
 *
 * The tests and their helpers keep their comments: the rules read the files
 * of the sources and the libraries of extract.json, tests left out. Like the
 * rest of the extraction this reads text only, with no compiler: the comments
 * are those the tokens of the catalog find (tokens.ts), which read the text
 * of JSX as code, so two slashes there (a URL) are taken for a comment. Such
 * a text is written as a string (`{'https://example.com'}`).
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, posix, relative } from 'node:path';
import { LANGUAGES, declarationIdOf, declarationOf, isNoteId, noteMarkersOf, parseComments, type Comment, type CommentStore } from './comments.js';
import { codeMaskOf, tokenize, type FlowComment } from './tokens.js';
import { commentFileOf, twinOf, type ExtractionDefinition } from './templates.js';

export interface CommentsViolation {
  /** The path of the file, as the caller names it. */
  path: string;
  /** The 1-based line. */
  line: number;
  rule: string;
  message: string;
}

/** The marker of a step: `// [id]`, `// [id] (feature: f)`, with its label after a space. */
const STEP_MARKER = /^\/\/ \[[a-z0-9-]+\](?: \(feature: [a-z0-9-]+\))?(?: |$)/;
/** A note marker: `// [^id]`. */
const NOTE_MARKER = /^\/\/ \[\^[A-Za-z0-9][A-Za-z0-9._-]*\]$/;
/** A comment a tool reads: a directive of a linter or of the compiler, a JSX pragma, a magic comment of a bundler, a reference. */
const DIRECTIVE =
  /^(?:\/\/\/\s*<|\/\/\s*(?:eslint-|@ts-|prettier-ignore|istanbul |c8 |v8 |biome-)|\/\*+\s*(?:eslint-|istanbul |c8 |v8 |@jsxImportSource|@jsxRuntime|@jsx |@jsxFrag|webpack[A-Z]|turbopack[A-Z]|@vite-ignore|[#@]__PURE__|@ts-|@license|@preserve))/;

/** Whether a path is a test or a helper of the tests, whose comments stay. */
export function isTestPath(path: string): boolean {
  return (
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(path) ||
    /(^|\/)(test-support|__tests__|__fixtures__|__mocks__)\//.test(path) ||
    /(^|\/)(test-helpers|test-utils)\.[cm]?[jt]sx?$/.test(path)
  );
}

/** Whether a comment of a source may stay in the code (see the module comment). */
export function isAllowedComment(source: string, comment: FlowComment): boolean {
  if (DIRECTIVE.test(comment.text)) return true;
  const lineStart = source.lastIndexOf('\n', comment.start - 1) + 1;
  const alone = source.slice(lineStart, comment.start).trim() === '';
  return alone && (STEP_MARKER.test(comment.text.trimEnd()) || NOTE_MARKER.test(comment.text.trimEnd()));
}

/** A top-level declaration at the start of a line, with its name. */
const DECLARATION =
  /^(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:function\s*\*?|const|let|var|class|interface|type|enum)\s*([A-Za-z_$][\w$]*)/gm;
/** The declaration of a class, an interface or a type, at any depth (an interface a `declare module` extends is indented), with its indentation and its name. */
const TYPE_DECLARATION = /^([ \t]*)(?:export\s+)?(?:declare\s+)?(?:abstract\s+)?(?:class|interface|type)\s+([A-Za-z_$][\w$]*)/gm;

/** The names a source declares at its top level, and for each type the text of its declaration. */
function declarationsOf(source: string): { names: Set<string>; types: Map<string, string> } {
  let mask: Uint8Array | undefined;
  try {
    mask = codeMaskOf(source);
  } catch {
    mask = undefined;
  }
  const isCode = (index: number) => mask === undefined || mask[index] === 1;
  const names = new Set<string>();
  for (const match of source.matchAll(DECLARATION)) {
    if (isCode(match.index as number)) names.add(match[1] as string);
  }
  const types = new Map<string, string>();
  for (const match of source.matchAll(TYPE_DECLARATION)) {
    const indent = (match[1] as string).length;
    if (!isCode((match.index as number) + indent)) continue;
    // The declaration runs to the next line that starts a statement at its indentation or less.
    const lines = source.slice(match.index as number).split('\n');
    let end = 1;
    for (; end < lines.length; end += 1) {
      const line = lines[end] as string;
      const text = line.trimStart();
      if (text !== '' && line.length - text.length <= indent && !/^[{})\]|&]/.test(text)) break;
    }
    const name = match[2] as string;
    types.set(name, `${types.get(name) ?? ''}\n${lines.slice(0, end).join('\n')}`);
  }
  return { names, types };
}

/** Whether the text of a type's declaration declares a member of that name. */
function declaresMember(declaration: string, member: string): boolean {
  const escaped = member.replace(/[$]/g, '\\$');
  return new RegExp(`(?:^|[\\s{;,(])(?:(?:public|private|protected|static|readonly|async|abstract|override)\\s+)*['"]?${escaped}['"]?\\??\\s*[(:<=;]`, 'm').test(declaration);
}

function lineOf(text: string, index: number): number {
  return text.slice(0, index).split('\n').length;
}

/**
 * The violations of the code of one source file: the comments it holds, and
 * the note markers that name no note of the comments file (`notes`: the ids
 * of its notes; `home`: the path the comments file is named by).
 */
export function lintSourceComments(input: { path: string; source: string; notes?: ReadonlySet<string>; home?: string }): CommentsViolation[] {
  const { path, source, notes } = input;
  const violations: CommentsViolation[] = [];
  let found: FlowComment[];
  try {
    found = tokenize(source, 0, source.length).comments;
  } catch (error) {
    return [{ path, line: 1, rule: 'no-comment', message: `the source cannot be read as tokens (${(error as Error).message})` }];
  }
  const home = input.home ?? 'the comments file';
  for (const comment of found) {
    if (isAllowedComment(source, comment)) continue;
    violations.push({
      path,
      line: lineOf(source, comment.start),
      rule: 'no-comment',
      message: `the code holds a comment ("${comment.text.replace(/\s+/g, ' ').slice(0, 40)}"): the words of a function go to its entry of ${home}, the words a statement needs for the map to a note (\`// [^id]\` here, an entry of that id there), and anything else is left unwritten`,
    });
  }
  for (const marker of noteMarkersOf(source)) {
    if (notes?.has(marker.id) === true) continue;
    violations.push({ path, line: marker.line, rule: 'note-undefined', message: `${home} has no note ${marker.id}: add the entry { "id": "${marker.id}", "${LANGUAGES[0] as string}": "words" } there` });
  }
  return violations;
}

/** The TypeScript files under a directory, node_modules left out, in a stable order. */
function listSourceFiles(directory: string): string[] {
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .sort()
    .flatMap((entry) => {
      const path = join(directory, entry);
      if (statSync(path).isDirectory()) return entry === 'node_modules' ? [] : listSourceFiles(path);
      return /\.tsx?$/.test(entry) && !/\.d\.ts$/.test(entry) ? [path] : [];
    });
}

/** The line of each entry of the text of a comments file, by its id: the first line that writes the id. */
function idLinesOf(text: string): Map<string, number> {
  const lines = new Map<string, number>();
  text.split('\n').forEach((line, index) => {
    const match = /^\s*"id"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(line);
    if (match === null) return;
    try {
      const id = JSON.parse(match[1] as string) as string;
      if (!lines.has(id)) lines.set(id, index + 1);
    } catch {
      // A string JSON cannot read is reported with the file.
    }
  });
  return lines;
}

function sameWords(a: Comment, b: Comment): boolean {
  return LANGUAGES.every((language) => a.words[language] === b.words[language]);
}

/**
 * The violations of the repository: every file of the directories of the
 * sources and the libraries of extract.json (tests left out), and the
 * comments file. A path is named from the root of the repository.
 */
export function lintRepositoryComments(definition: ExtractionDefinition, packageRoot: string, repositoryRoot: string): CommentsViolation[] {
  const violations: CommentsViolation[] = [];
  const label = (absolute: string) => relative(repositoryRoot, absolute).split('\\').join('/');
  const commentsFile = definition.comments === undefined ? undefined : join(packageRoot, definition.comments);
  const home = commentsFile === undefined ? undefined : label(commentsFile);
  let store: CommentStore = { comments: new Map(), problems: [] };
  let idLines = new Map<string, number>();
  if (commentsFile !== undefined && home !== undefined && existsSync(commentsFile)) {
    const text = readFileSync(commentsFile, 'utf-8');
    try {
      store = parseComments(text);
      idLines = idLinesOf(text);
    } catch (error) {
      violations.push({ path: home, line: 1, rule: 'comments-invalid', message: `the comments file cannot be read (${(error as Error).message})` });
    }
  }
  const at = (id: string | undefined) => (id === undefined ? 1 : (idLines.get(id) ?? 1));
  for (const problem of store.problems) violations.push({ path: home ?? 'the comments file', line: at(problem.id), rule: problem.rule, message: problem.id === undefined ? `entry ${problem.index + 1}: ${problem.message}` : problem.message });

  // The roots a declaration is named by, the libraries first: a file under the directory of a library inside a source (core) is the library's.
  const roots: Array<{ name: string; directory: string }> = [
    ...Object.entries(definition.libraries ?? {}).map(([name, library]) => ({ name, directory: posix.normalize(library.directory) })),
    ...Object.entries(definition.sources).map(([name, source]) => ({ name, directory: posix.normalize(source.directory) })),
  ];
  const fileOf = (place: string): string | undefined => {
    for (const root of roots) {
      const within = posix.relative(root.directory, place);
      if (within !== '' && !within.startsWith('..')) return `${root.name}:${within}`;
    }
    return undefined;
  };

  const notes = new Set([...store.comments.keys()].filter((id) => isNoteId(id)));
  const used = new Set<string>();
  const sources = new Map<string, { path: string; source: string }>();
  const seen = new Set<string>();
  for (const root of roots) {
    for (const absolute of listSourceFiles(join(packageRoot, root.directory))) {
      const path = label(absolute);
      if (seen.has(path) || isTestPath(path)) continue;
      seen.add(path);
      const source = readFileSync(absolute, 'utf-8');
      const file = fileOf(posix.join(root.directory, relative(join(packageRoot, root.directory), absolute).split('\\').join('/')));
      if (file !== undefined) sources.set(file, { path, source });
      for (const marker of noteMarkersOf(source)) used.add(marker.id);
      violations.push(...lintSourceComments({ path, source, notes, ...(home === undefined ? {} : { home }) }));
    }
  }
  if (home === undefined) return sort(violations);

  const declarations = new Map<string, ReturnType<typeof declarationsOf>>();
  for (const comment of store.comments.values()) {
    const declaration = declarationOf(comment.id);
    if (declaration === undefined) {
      if (!used.has(comment.id)) violations.push({ path: home, line: at(comment.id), rule: 'note-unused', message: `no marker names the note ${comment.id}: delete the entry, or write \`// [^${comment.id}]\` above its statement` });
      continue;
    }
    const found = sources.get(declaration.file);
    if (found === undefined) {
      const [root, module] = [declaration.file.slice(0, declaration.file.indexOf(':')), declaration.file.slice(declaration.file.indexOf(':') + 1)];
      const directory = roots.find((candidate) => candidate.name === root)?.directory;
      const owner = directory === undefined ? undefined : fileOf(posix.join(directory, module));
      const reason =
        directory === undefined
          ? `extract.json has no source or library "${root}"`
          : owner !== undefined && owner !== declaration.file && sources.has(owner)
            ? `the file is named by the root that holds it: write ${declarationIdOf(owner, declaration.name)}`
            : `there is no source file ${label(join(packageRoot, directory, module))} (a test keeps its comments in its code)`;
      violations.push({ path: home, line: at(comment.id), rule: 'comment-orphan', message: `${comment.id}: ${reason}. Delete the entry, or name the file its declaration is in` });
      continue;
    }
    const declared = declarations.get(declaration.file) ?? declarationsOf(found.source);
    declarations.set(declaration.file, declared);
    const [owner, member] = declaration.name.split('.') as [string, string?];
    const known = member === undefined ? declared.names.has(owner) : declared.types.has(owner) && declaresMember(declared.types.get(owner) as string, member);
    if (!known) {
      violations.push({
        path: home,
        line: at(comment.id),
        rule: 'comment-unknown',
        message: `${found.path} declares no ${member === undefined ? `function, constant or type ${declaration.name}` : `member ${member} of a type ${owner}`}: delete the entry ${comment.id}, or name what it is about`,
      });
    }
  }
  // A declaration of a file of a twin directory keeps an entry only when it says something else.
  for (const name of Object.keys(definition.sources)) {
    for (const comment of store.comments.values()) {
      const declaration = declarationOf(comment.id);
      if (declaration === undefined || !declaration.file.startsWith(`${name}:`)) continue;
      const twin = twinOf(name, declaration.file.slice(name.length + 1), definition);
      if (twin === undefined) continue;
      const other = declarationIdOf(commentFileOf(twin.source, twin.path, definition), declaration.name);
      const said = store.comments.get(other);
      if (said !== undefined && sameWords(said, comment)) {
        violations.push({ path: home, line: at(comment.id), rule: 'comment-same-as-twin', message: `${comment.id} says what the entry of its twin says (${other}): delete it, the declaration takes the words of its twin` });
      }
    }
  }
  return sort(violations);
}

/**
 * How much of the comments file is written in each language: the number of
 * its entries, and for each language the ids of the entries without words in
 * it. Undefined without a comments file that can be read.
 */
export function commentsCoverage(definition: ExtractionDefinition, packageRoot: string): { entries: number; missing: Record<string, string[]> } | undefined {
  if (definition.comments === undefined || !existsSync(join(packageRoot, definition.comments))) return undefined;
  let store: CommentStore;
  try {
    store = parseComments(readFileSync(join(packageRoot, definition.comments), 'utf-8'));
  } catch {
    return undefined;
  }
  const missing: Record<string, string[]> = {};
  for (const language of LANGUAGES) missing[language] = [...store.comments.values()].filter((comment) => comment.words[language] === undefined).map((comment) => comment.id);
  return { entries: store.comments.size, missing };
}

function sort(violations: CommentsViolation[]): CommentsViolation[] {
  return violations.sort((a, b) => (a.path === b.path ? a.line - b.line : a.path < b.path ? -1 : 1));
}
