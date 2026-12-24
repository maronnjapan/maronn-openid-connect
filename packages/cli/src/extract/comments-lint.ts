/**
 * The rules that keep the comments of the provider's code in the comments
 * files (comments.ts), checked by `pnpm run lint`
 * (.github/scripts/lint-comments.mjs).
 *
 *   - the code holds no comment (`no-comment`), but for the marker of a step
 *     (`// [id] Label — Spec`), a note marker (`// [^id]`), both alone on
 *     their line, and a directive for a tool (`// eslint-disable-next-line`,
 *     `// @ts-expect-error`, a JSX pragma, a magic comment of a bundler)
 *   - a note marker names a note its comments file defines (`note-undefined`),
 *     once (`note-repeated`), and the comments file defines no note that no
 *     marker names (`note-unused`), nor the same note twice (`note-twice`)
 *   - a section names something its source file declares, a function, a
 *     constant, a type, or a member of a type as `Type.member`
 *     (`section-unknown`), once (`section-twice`)
 *   - a comments file has its source file (`comments-orphan`), and a file of
 *     a twin directory keeps no comments file that says what the one of its
 *     twin says (`comments-same-as-twin`)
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
import { commentsPathOf, noteMarkersOf, parseComments } from './comments.js';
import { codeMaskOf, tokenize, type FlowComment } from './tokens.js';
import { readOwnSourceComments, readSourceComments, type ExtractionDefinition } from './templates.js';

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
const NOTE_MARKER = /^\/\/ \[\^[A-Za-z0-9_-]+\]$/;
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
 * The violations of one source file: the comments its code holds, and how
 * its note markers and the comments file it takes (its own, or the one of its
 * twin; its text and the path it is named by) fit each other.
 */
export function lintSourceComments(input: { path: string; source: string; comments?: { path: string; text: string } }): CommentsViolation[] {
  const { path, source, comments } = input;
  const violations: CommentsViolation[] = [];
  let found: FlowComment[];
  try {
    found = tokenize(source, 0, source.length).comments;
  } catch (error) {
    return [{ path, line: 1, rule: 'no-comment', message: `the source cannot be read as tokens (${(error as Error).message})` }];
  }
  const home = comments?.path ?? 'its comments file';
  for (const comment of found) {
    if (isAllowedComment(source, comment)) continue;
    violations.push({
      path,
      line: lineOf(source, comment.start),
      rule: 'no-comment',
      message: `the code holds a comment ("${comment.text.replace(/\s+/g, ' ').slice(0, 40)}"): the words of a function go to its section of ${home}, the words a statement needs for the map to a note (\`// [^id]\` here, \`[^id]: words\` there), and anything else is left unwritten`,
    });
  }
  const markers = noteMarkersOf(source);
  if (comments === undefined) {
    for (const marker of markers) violations.push({ path, line: marker.line, rule: 'note-undefined', message: `the note marker [^${marker.id}] names a note, and the file has no comments file to define it` });
    return violations;
  }
  const file = parseComments(comments.text);
  const used = new Set<string>();
  for (const marker of markers) {
    if (used.has(marker.id)) violations.push({ path, line: marker.line, rule: 'note-repeated', message: `the note marker [^${marker.id}] is written twice: a note is the words of one statement` });
    used.add(marker.id);
    if ((file.notes.get(marker.id) ?? '') === '') violations.push({ path, line: marker.line, rule: 'note-undefined', message: `${comments.path} defines no note [^${marker.id}]: write \`[^${marker.id}]: words\` there` });
  }
  const lines = comments.text.split('\n');
  const lineOfText = (text: string) => Math.max(1, lines.findIndex((line) => line.startsWith(text)) + 1);
  const defined = new Set<string>();
  for (const id of file.sections.flatMap((section) => section.notes)) {
    if (defined.has(id)) violations.push({ path: comments.path, line: lineOfText(`[^${id}]:`), rule: 'note-twice', message: `the note [^${id}] is defined twice` });
    defined.add(id);
    if (!used.has(id)) violations.push({ path: comments.path, line: lineOfText(`[^${id}]:`), rule: 'note-unused', message: `no marker of ${path} names the note [^${id}]: delete it, or write \`// [^${id}]\` above its statement` });
  }
  const declared = declarationsOf(source);
  const sections = new Set<string>();
  for (const { name } of file.sections) {
    if (name === '') continue;
    if (sections.has(name)) violations.push({ path: comments.path, line: lineOfText(`## ${name}`), rule: 'section-twice', message: `the section ${name} is written twice` });
    sections.add(name);
    const [owner, member] = name.split('.') as [string, string?];
    const known = member === undefined ? declared.names.has(owner) : declared.types.has(owner) && declaresMember(declared.types.get(owner) as string, member);
    if (!known) violations.push({ path: comments.path, line: lineOfText(`## ${name}`), rule: 'section-unknown', message: `${path} declares no ${member === undefined ? `function, constant or type ${name}` : `member ${member} of a type ${owner}`}: delete the section, or name what it is about` });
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

/**
 * The violations of the repository: every file of the directories of the
 * sources and the libraries of extract.json (tests left out), and every
 * comments file. A path is named from the root of the repository.
 */
export function lintRepositoryComments(definition: ExtractionDefinition, packageRoot: string, repositoryRoot: string): CommentsViolation[] {
  const violations: CommentsViolation[] = [];
  const label = (absolute: string) => relative(repositoryRoot, absolute).split('\\').join('/');
  const seen = new Set<string>();
  // The comments file each file takes, by its absolute path: its own, or for a file of a twin directory the one of its twin.
  const taken = new Map<string, { path: string; text: string }>();
  const places: Array<{ directory: string; comments?: string }> = [];
  for (const library of Object.values(definition.libraries ?? {})) places.push({ directory: library.directory, ...(library.comments === undefined ? {} : { comments: library.comments }) });
  for (const [name, source] of Object.entries(definition.sources)) {
    places.push({ directory: source.directory, ...(source.comments === undefined ? {} : { comments: source.comments }) });
    if (source.comments === undefined) continue;
    const own = readOwnSourceComments(name, definition, packageRoot);
    for (const [path, text] of readSourceComments(name, definition, packageRoot)) {
      const absolute = join(packageRoot, source.directory, path);
      if (own.has(path)) {
        taken.set(absolute, { path: label(join(packageRoot, source.comments, commentsPathOf(path))), text });
        continue;
      }
      for (const [directory, twin] of Object.entries(source.twins ?? {})) {
        const twinComments = definition.sources[twin.source]?.comments;
        if (!path.startsWith(`${directory}/`) || twinComments === undefined) continue;
        taken.set(absolute, { path: label(join(packageRoot, twinComments, commentsPathOf(posix.join(twin.path, path.slice(directory.length + 1))))), text });
      }
    }
    // A file of a twin directory keeps a comments file only when it says something else.
    for (const [directory, twin] of Object.entries(source.twins ?? {})) {
      const other = readOwnSourceComments(twin.source, definition, packageRoot);
      for (const [path, text] of own) {
        if (!path.startsWith(`${directory}/`)) continue;
        if (other.get(posix.join(twin.path, path.slice(directory.length + 1))) !== text) continue;
        violations.push({
          path: label(join(packageRoot, source.comments, commentsPathOf(path))),
          line: 1,
          rule: 'comments-same-as-twin',
          message: `the file says what the comments file of its twin says (${twin.source}: ${posix.join(twin.path, path.slice(directory.length + 1))}): delete it, the file takes the one of its twin`,
        });
      }
    }
  }
  for (const place of places) {
    if (place.comments === undefined) continue;
    const directory = join(packageRoot, place.comments);
    for (const file of existsSync(directory) ? listAll(directory) : []) {
      const path = relative(directory, file).split('\\').join('/');
      const suffix = commentsPathOf('');
      if (!path.endsWith(suffix)) continue;
      const source = join(packageRoot, place.directory, path.slice(0, -suffix.length));
      if (!taken.has(source)) taken.set(source, { path: label(file), text: readFileSync(file, 'utf-8') });
      if (!existsSync(source)) violations.push({ path: label(file), line: 1, rule: 'comments-orphan', message: `there is no source file ${label(source)}: delete the comments file, or move it with its source` });
    }
  }
  for (const place of places) {
    for (const file of listSourceFiles(join(packageRoot, place.directory))) {
      const path = label(file);
      if (seen.has(path) || isTestPath(path)) continue;
      seen.add(path);
      const comments = taken.get(file);
      violations.push(...lintSourceComments({ path, source: readFileSync(file, 'utf-8'), ...(comments === undefined ? {} : { comments }) }));
    }
  }
  return violations.sort((a, b) => (a.path === b.path ? a.line - b.line : a.path < b.path ? -1 : 1));
}

/** Every file under a directory. */
function listAll(directory: string): string[] {
  return readdirSync(directory)
    .sort()
    .flatMap((entry) => {
      const path = join(directory, entry);
      return statSync(path).isDirectory() ? listAll(path) : [path];
    });
}
