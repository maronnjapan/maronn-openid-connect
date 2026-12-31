/**
 * The functions of the provider and its libraries, described from the source
 * text.
 *
 * A description is of one function declaration (`function name(...) {...}`,
 * exported or not) of a root: a library (core, which sits in the Hono source,
 * and the packages experimental and google-login) or an extracted app source
 * (hono, nextjs). It carries what its JSDoc says — the summary (its first
 * paragraph), the specification sections (`@spec`, or the references the text
 * names), what it throws — and the JSDoc is the entry of the function in the
 * comments file (comments.ts), where the code keeps its words.
 *
 * Like the step meta (meta.ts), the functions are described without a compiler
 * and without importing the modules: the repository rules keep a function's
 * JSDoc right above its declaration and declare functions with `function`, not
 * as arrow constants, so the text is enough. What a function calls the text
 * does not tell: the build of the CLI reads that with the TypeScript compiler
 * and writes it to the graph (graph.ts) with these descriptions.
 */
import { posix } from 'node:path';
import { codeOf, type StepKind } from './meta.js';
import { codeMaskOf } from './tokens.js';
import { jsDocOf, type CommentFile } from './comments.js';
import { joinLines, joinLinesFlat } from './prose.js';

/** The responsibility of a function: the step kinds, or `other` for one the name does not tell. */
export type FunctionKind = StepKind | 'other';

/** One function of a root, as its source describes it. */
export interface FunctionDescription {
  /** `<root>:<module>#<name>`, unique across the roots. */
  id: string;
  name: string;
  /** The root the function is in: a library (core, experimental, google-login) or an app source (hono, nextjs). */
  package: string;
  /** The file, relative to the root. */
  module: string;
  /** The line of the declaration (1-based). */
  line: number;
  exported: boolean;
  kind: FunctionKind;
  /** The first paragraph of the JSDoc; empty without one. */
  summary: string;
  /** The rest of the JSDoc text, tags left out. */
  description?: string;
  /** The specification sections (`@spec` tags, or the references the JSDoc names). */
  spec?: string[];
  /** What the function throws (`@throws` tags, and the errors its body constructs). */
  throws?: string[];
}

/** A root the functions are read from: the files of a library or of an app source. */
export interface FunctionRoot {
  /** The name of the root, the first part of every id (core, hono, ...). */
  name: string;
  /**
   * The directory of the root, in a space every root shares (extract.json:
   * relative to the CLI package). With it, a root leaves out the files under
   * the directory of a root inside it (core, in the Hono source).
   */
  directory?: string;
  /** The files of the root (path relative to the root → text), tests left out. */
  files: ReadonlyMap<string, string>;
  /**
   * The comments of the files of the root (comments.ts): the path of a
   * source file relative to the root → the comments it takes. The words of a
   * function there are its JSDoc; a function without any is read from the
   * JSDoc right above its declaration.
   */
  comments?: ReadonlyMap<string, CommentFile>;
}

/** A function's verb decides its kind; `@kind` in the JSDoc overrides. The first match wins. */
const KIND_OF_VERB: ReadonlyArray<readonly [RegExp, FunctionKind]> = [
  [/^(respond|render|redirect|reply|answer)(?=[A-Z]|$)/, 'respond'],
  [/^(parse|extract|read)(?=[A-Z]|$)/, 'parse'],
  [/^(resolve|find|lookup|load|fetch|select|get|pick|locate)(?=[A-Z]|$)/, 'resolve'],
  [/^(validate|verify|require|reject|assert|check|ensure|match|confirm|authenticate)(?=[A-Z]|$)/, 'validate'],
  [/^(decide|should|is|has|can|requires|apply|determine|needs|accepts|allows|supports|evaluate|matches|returns)(?=[A-Z]|$)/, 'decide'],
  [/^(dispatch|redeem|exchange|handle|route|process|run|submit|prepare|approve|deny|continue)(?=[A-Z]|$)/, 'dispatch'],
  [/^(issue|generate|create|mint|sign|establish|start|open)(?=[A-Z]|$)/, 'issue'],
  [/^(persist|record|store|save|consume|revoke|delete|remove|complete|mark|register|clear|rotate|update|set|put|bind)(?=[A-Z]|$)/, 'persist'],
  [/^(build|compute|encode|decode|format|normalize|to|filter|derive|hash|describe|merge|map|convert|serialize|strip|split|join|compare|list|sort|wrap|with|without|restore|sanitize|copy|import|export|define)(?=[A-Z]|$)/, 'transform'],
];

const FUNCTION_KINDS: ReadonlySet<string> = new Set<string>([
  'parse', 'resolve', 'validate', 'decide', 'dispatch', 'issue', 'persist', 'transform', 'respond', 'other',
]);

/**
 * A reference to a specification section in prose: the document, then the
 * sections (`§3.1.3.6 / §12.1`, `Section 2.3`). Used when a JSDoc has no
 * `@spec` tag.
 */
const SPEC_REFERENCE =
  /(?:OIDC (?:Core|Discovery|Session|Registration|Front-Channel Logout|Back-Channel Logout) 1\.0|OpenID Connect [A-Za-z -]+? 1\.0|RP-Initiated Logout 1\.0|CIBA Core 1\.0|OAuth 2\.[01](?: (?:Multiple Response Type Encoding Practices|Form Post Response Mode|Token Exchange|Device Authorization Grant|Security BCP))?|RFC ?\d{4}|JARM|ID-JAG draft|WAG draft-02|FAPI [\d.]+)(?:\s*(?:§|Section\s+|Sec\.\s*)\s*\d+(?:\.\d+)*(?:\s*\/\s*(?:§\s*|Section\s+)?\d+(?:\.\d+)*)*)?/g;

/** A function kind the name tells, or `other`. */
export function inferFunctionKind(name: string): FunctionKind {
  for (const [verb, kind] of KIND_OF_VERB) {
    if (verb.test(name)) return kind;
  }
  return 'other';
}

/** `Section 2.3` → `§2.3`, so the same section reads the same way wherever it was written. */
function normalizeSpec(text: string): string {
  return text
    .replace(/\bSection\s+/g, '§')
    .replace(/\bSec\.\s*/g, '§')
    .replace(/§\s+/g, '§')
    .replace(/\s*\/\s*/g, ' / ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The specification references a text names, each once, in order. */
export function specReferencesOf(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(SPEC_REFERENCE)) {
    const reference = normalizeSpec(match[0]);
    if (!found.includes(reference)) found.push(reference);
  }
  return found;
}

/** What a JSDoc block says: the paragraphs of its text and its tags. */
export interface JsDoc {
  summary: string;
  description: string;
  /** Tag name → the texts of that tag, in order. */
  tags: Map<string, string[]>;
}

/** Read a `/** ... *\/` block. */
export function parseJsDoc(comment: string): JsDoc {
  const body = comment.replace(/^\/\*\*/, '').replace(/\*\/$/, '');
  const lines = body.split('\n').map((line) => line.replace(/^\s*\*\s?/, '').trimEnd());
  // Lines before the first tag are the text; a tag runs to the next tag.
  const textLines: string[] = [];
  const tags = new Map<string, string[]>();
  let current: { name: string; lines: string[] } | undefined;
  for (const line of lines) {
    const tag = /^@([a-zA-Z]+)\s?(.*)$/.exec(line);
    if (tag) {
      if (current) pushTag(tags, current);
      current = { name: tag[1] as string, lines: [tag[2] ?? ''] };
    } else if (current) {
      current.lines.push(line);
    } else {
      textLines.push(line);
    }
  }
  if (current) pushTag(tags, current);
  // Paragraphs are separated by blank lines; the first is the summary, on one line.
  const paragraphs: string[][] = [[]];
  for (const line of textLines) {
    if (line.trim() === '') {
      if ((paragraphs[paragraphs.length - 1] as string[]).length > 0) paragraphs.push([]);
      continue;
    }
    (paragraphs[paragraphs.length - 1] as string[]).push(line.trim());
  }
  const filled = paragraphs.filter((lines) => lines.length > 0);
  return {
    summary: filled.length === 0 ? '' : joinLinesFlat(filled[0] as string[]),
    description: filled.slice(1).map(joinLines).join('\n\n'),
    tags,
  };
}

function pushTag(tags: Map<string, string[]>, tag: { name: string; lines: string[] }): void {
  const text = joinLinesFlat(tag.lines);
  const list = tags.get(tag.name) ?? [];
  list.push(text);
  tags.set(tag.name, list);
}

/** A top-level function declaration of a file. */
interface Declaration {
  name: string;
  exported: boolean;
  /** The offset of the declaration (its `export`, or its `function`). */
  index: number;
  /** What the function's documentation says: its words in the comments file, else the JSDoc right above it. */
  doc?: string;
  /** The range of the body, braces included; undefined for a declaration without one (an overload). */
  body?: { start: number; end: number };
}

/** One file of a root, parsed. */
interface ParsedFile {
  path: string;
  source: string;
  /** 1 where the character is code (not a string, not a comment). */
  code: Uint8Array;
  declarations: Declaration[];
}

/**
 * Which characters of a source are code: read with the tokenizer (tokens.ts),
 * which knows regular expressions and template literals; a source it cannot
 * read falls back to codeOf (strings and comments only).
 */
function codeMask(source: string): Uint8Array {
  try {
    return codeMaskOf(source);
  } catch {
    const mask = new Uint8Array(source.length);
    for (const { index } of codeOf(source, 0)) mask[index] = 1;
    return mask;
  }
}

/** The end (exclusive) of the balanced group that opens at `open` (a `(`, `<` or `{`), or -1. */
function closeOf(file: ParsedFile, open: number, openChar: string, closeChar: string): number {
  let depth = 0;
  for (let index = open; index < file.source.length; index += 1) {
    if (file.code[index] !== 1) continue;
    const char = file.source[index];
    if (char === openChar) depth += 1;
    else if (char === closeChar) {
      depth -= 1;
      if (depth === 0) return index + 1;
    }
  }
  return -1;
}

/** The next offset at or after `from` whose character is code and not whitespace. */
function nextCode(file: ParsedFile, from: number): number {
  for (let index = from; index < file.source.length; index += 1) {
    if (file.code[index] === 1 && !/\s/.test(file.source[index] as string)) return index;
  }
  return -1;
}

/**
 * The body of a function declaration whose name ends at `afterName`: skip the
 * type parameters and the parameter list, then the return type. A brace
 * group of the return type is followed by `{`, `|`, `&`, `[` or `)`; the body
 * is the first brace group that is not, outside any `<...>`.
 */
function bodyOf(file: ParsedFile, afterName: number): { start: number; end: number } | undefined {
  let index = nextCode(file, afterName);
  if (index === -1) return undefined;
  if (file.source[index] === '<') {
    index = closeOf(file, index, '<', '>');
    if (index === -1) return undefined;
    index = nextCode(file, index);
  }
  if (index === -1 || file.source[index] !== '(') return undefined;
  index = closeOf(file, index, '(', ')');
  if (index === -1) return undefined;
  let angle = 0;
  for (; index < file.source.length; index += 1) {
    if (file.code[index] !== 1) continue;
    const char = file.source[index];
    if (char === ';') return undefined;
    if (char === '<') angle += 1;
    else if (char === '>' && file.source[index - 1] !== '=') angle = Math.max(0, angle - 1);
    else if (char === '{') {
      const end = closeOf(file, index, '{', '}');
      if (end === -1) return undefined;
      const next = nextCode(file, end);
      const nextChar = next === -1 ? '' : (file.source[next] as string);
      if (angle === 0 && (nextChar === '' || !'{|&[)'.includes(nextChar))) return { start: index, end };
      index = end - 1;
    }
  }
  return undefined;
}

/**
 * The JSDoc block whose end is right above `index` (only whitespace between),
 * if any. A `// eslint-disable-next-line` comment between the block and the
 * declaration is skipped, as the lint of the function documentation allows it.
 */
function jsDocAbove(source: string, index: number): string | undefined {
  const disable = /\n[ \t]*\/\/ eslint-disable-next-line[^\n]*\n$/.exec(source.slice(0, index));
  let end = disable ? disable.index + 1 : index;
  while (end > 0 && /\s/.test(source[end - 1] as string)) end -= 1;
  if (!source.endsWith('*/', end)) return undefined;
  const start = source.lastIndexOf('/**', end - 2);
  if (start === -1) return undefined;
  // The block must be the one that ends here, not an earlier one.
  if (source.indexOf('*/', start + 3) !== end - 2) return undefined;
  return source.slice(start, end);
}

function parseFile(path: string, source: string, comments?: CommentFile): ParsedFile {
  const file: ParsedFile = {
    path,
    source,
    code: codeMask(source),
    declarations: [],
  };
  const pattern = /^(export\s+)?(async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/gm;
  for (const match of source.matchAll(pattern)) {
    const index = match.index as number;
    if (file.code[index] !== 1) continue;
    const name = match[3] as string;
    const declaration: Declaration = { name, exported: match[1] !== undefined, index };
    const doc = jsDocOf(comments?.docs.get(name)) ?? jsDocAbove(source, index);
    if (doc !== undefined) declaration.doc = doc;
    const body = bodyOf(file, index + match[0].length);
    if (body !== undefined) declaration.body = body;
    file.declarations.push(declaration);
  }
  return file;
}

function lineOf(source: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i += 1) if (source.charCodeAt(i) === 10) line += 1;
  return line;
}

/** An error a body constructs: `new TokenError(TokenErrorCode.InvalidClient, ...)` → `TokenError(InvalidClient)`. */
function constructedErrors(file: ParsedFile, start: number, end: number): string[] {
  const found: string[] = [];
  const text = file.source.slice(start, end);
  const pattern = /\bnew\s+([A-Z][\w$]*Error)\s*\(\s*(?:([A-Z][\w$]*)\.([A-Za-z_$][\w$]*)|'([a-z_]+)')?/g;
  for (const match of text.matchAll(pattern)) {
    if (file.code[start + (match.index as number)] !== 1) continue;
    const code = match[3] ?? match[4];
    const label = code === undefined ? (match[1] as string) : `${match[1]}(${code})`;
    if (!found.includes(label)) found.push(label);
  }
  return found;
}

/** The description of a declaration of a file. */
function descriptionOf(root: string, file: ParsedFile, declaration: Declaration): FunctionDescription {
  const doc = declaration.doc === undefined ? undefined : parseJsDoc(declaration.doc);
  const kindTag = doc?.tags.get('kind')?.[0]?.trim();
  const kind: FunctionKind =
    kindTag !== undefined && FUNCTION_KINDS.has(kindTag) ? (kindTag as FunctionKind) : inferFunctionKind(declaration.name);
  const specTags = doc?.tags.get('spec')?.map(normalizeSpec).filter((text) => text.length > 0) ?? [];
  const spec =
    specTags.length > 0
      ? specTags
      : doc === undefined
        ? []
        : specReferencesOf(`${doc.summary}\n${doc.description}`);
  const throwsTags = doc?.tags.get('throws') ?? [];
  const constructed = declaration.body ? constructedErrors(file, declaration.body.start, declaration.body.end) : [];
  const throws = [...throwsTags, ...constructed.filter((label) => !throwsTags.some((tag) => tag.includes(label)))];
  const description: FunctionDescription = {
    id: idOf(root, file.path, declaration.name),
    name: declaration.name,
    package: root,
    module: file.path,
    line: lineOf(file.source, declaration.index),
    exported: declaration.exported,
    kind,
    summary: doc?.summary ?? '',
  };
  if (doc !== undefined && doc.description.length > 0) description.description = doc.description;
  if (spec.length > 0) description.spec = spec;
  if (throws.length > 0) description.throws = throws;
  return description;
}

/** Whether a file of a root is that of a root inside it: the innermost directory that holds it is another root's (core, in the Hono source). */
function isInnerFile(root: FunctionRoot, path: string, roots: readonly FunctionRoot[]): boolean {
  if (root.directory === undefined) return false;
  const directory = posix.normalize(root.directory);
  const place = posix.join(directory, path);
  return roots.some((other) => {
    if (other === root || other.directory === undefined) return false;
    const inner = posix.normalize(other.directory);
    return inner.startsWith(`${directory}/`) && place.startsWith(`${inner}/`);
  });
}

/** Code-unit order, the same on every platform and locale (unlike localeCompare). */
function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** The id of a function: `<root>:<module>#<name>`. */
export function idOf(root: string, module: string, name: string): string {
  return `${root}:${module}#${name}`;
}

/** Every function of the roots, by id, in the order of the ids (see the module comment). */
export function describeFunctions(roots: readonly FunctionRoot[]): Record<string, FunctionDescription> {
  const found: FunctionDescription[] = [];
  for (const root of roots) {
    for (const [path, source] of root.files) {
      if (!/\.tsx?$/.test(path) || isInnerFile(root, path, roots)) continue;
      const file = parseFile(path, source, root.comments?.get(path));
      for (const declaration of file.declarations) found.push(descriptionOf(root.name, file, declaration));
    }
  }
  return Object.fromEntries(found.sort((a, b) => compare(a.id, b.id)).map((description) => [description.id, description]));
}
