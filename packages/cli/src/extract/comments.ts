/**
 * The comments of the provider's code, kept outside the code, in one file.
 *
 * The code of the apps and the libraries carries no prose: what a function
 * does, what a member of an interface is for and what a statement is about
 * are written in the comments file of the repository (comments.json;
 * extract.json names it). The file is one array with an entry for each
 * comment: its id, and its words in each language it is written in
 * (LANGUAGES), a string for one line and an array of lines for more.
 *
 *   { "id": "token.authenticate-client.1", "ja": "…", "en": "…" }
 *
 * The code only names the entries:
 *
 *   - a function, a constant or a member of an interface is named by where
 *     it is declared, `root:module#name`
 *     (`core:access-token.ts#generateAccessToken`, `Type.member` for a
 *     member): the entry of that id holds the text its JSDoc would hold, tags
 *     included
 *   - a statement is named by a note marker on the line above it,
 *     `// [^id]`: the entry of that id holds its words, on one line
 *
 * The function catalog, the step catalog, the provider map and the lints read
 * the words from the file, in one language (languageOf): an entry that is not
 * written in it is read in a language it is written in. Where a reader takes
 * the comment out of the text of the code (the words of a statement in the
 * map), the note markers are replaced by their words first (withNotes): the
 * replacement keeps every line at its number, so the lines of the map stay
 * the lines of the file. The generated code carries neither: the generator
 * removes the note markers (withoutNoteMarkers).
 *
 * Like the rest of the extraction this reads text only, with no compiler.
 */

import { tokenize } from './tokens.js';

/** A language the comments are written in. */
export type Language = 'ja' | 'en';

/** The languages of the comments file, the default first: an entry not written in the language asked for is read in the first of these it is written in. */
export const LANGUAGES: readonly Language[] = ['ja', 'en'];

/** The environment variable that names the language the comments are read in. */
export const LANGUAGE_VARIABLE = 'COMMENTS_LANG';

/**
 * The language the comments are read in: the one COMMENTS_LANG names, or the
 * default (Japanese) without it.
 *
 * @throws {Error} when the name is no language of the comments file.
 */
export function languageOf(name: string | undefined = process.env[LANGUAGE_VARIABLE]): Language {
  if (name === undefined || name === '') return LANGUAGES[0] as Language;
  if ((LANGUAGES as readonly string[]).includes(name)) return name as Language;
  throw new Error(`${LANGUAGE_VARIABLE} is "${name}": the comments are written in ${LANGUAGES.join(' and ')}`);
}

/** A comment of the comments file. */
export interface Comment {
  id: string;
  /** Its words in each language it is written in; the lines of a text are joined by line breaks. */
  words: Partial<Record<Language, string>>;
}

/** What the comments file says that cannot be read. */
export interface CommentProblem {
  /** The 0-based index of the entry in the array. */
  index: number;
  /** The id of the entry, when it has one. */
  id?: string;
  rule: 'entry-invalid' | 'id-invalid' | 'id-twice' | 'words-missing' | 'note-lines';
  message: string;
}

/** The comments file, read. */
export interface CommentStore {
  /** Id → the comment, in the order of the file. */
  comments: Map<string, Comment>;
  problems: CommentProblem[];
}

/** The id of a note: letters, digits, dots, hyphens and underscores (`token.authenticate-client.1`). */
const NOTE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
/** The id of the words of a declaration: `root:module#name`, or `root:module#Type.member`. */
const DECLARATION_ID = /^([a-z][a-z0-9-]*:[^#\s]+)#([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)?)$/;
/** A note marker, alone on its line: `// [^id]`. */
const NOTE_MARKER = /^([ \t]*)\/\/ \[\^([A-Za-z0-9][A-Za-z0-9._-]*)\][ \t]*$/;

/** Whether an id is the id of a note (and not of the words of a declaration). */
export function isNoteId(id: string): boolean {
  return NOTE_ID.test(id);
}

/** The file (`root:module`) and the name of the id of the words of a declaration; undefined for another id. */
export function declarationOf(id: string): { file: string; name: string } | undefined {
  const match = DECLARATION_ID.exec(id);
  return match === null ? undefined : { file: match[1] as string, name: match[2] as string };
}

/** The id of the words of a declaration of a file (`root:module`). */
export function declarationIdOf(file: string, name: string): string {
  return `${file}#${name}`;
}

/** The words of an entry in a language: a string, or the lines of an array; undefined for anything else. */
function textOf(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && value.every((line) => typeof line === 'string')) return (value as string[]).map((line) => line.trimEnd()).join('\n');
  return undefined;
}

/**
 * Read the comments file (see the module comment). An entry that cannot be
 * read is left out and reported (problems).
 *
 * @throws {SyntaxError} when the text is not JSON.
 * @throws {Error} when the JSON is not an array.
 */
export function parseComments(text: string): CommentStore {
  const entries: unknown = JSON.parse(text);
  if (!Array.isArray(entries)) throw new Error('the comments file is not an array of entries');
  const store: CommentStore = { comments: new Map(), problems: [] };
  entries.forEach((entry: unknown, index) => {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      store.problems.push({ index, rule: 'entry-invalid', message: 'the entry is not an object with an id and its words' });
      return;
    }
    const { id, ...rest } = entry as Record<string, unknown>;
    if (typeof id !== 'string' || id === '') {
      store.problems.push({ index, rule: 'entry-invalid', message: 'the entry has no id' });
      return;
    }
    if (!isNoteId(id) && declarationOf(id) === undefined) {
      store.problems.push({ index, id, rule: 'id-invalid', message: `"${id}" is neither the id of a note (letters, digits, dots, hyphens) nor the id of a declaration (root:module#name)` });
      return;
    }
    if (store.comments.has(id)) {
      store.problems.push({ index, id, rule: 'id-twice', message: `the id ${id} is written twice` });
      return;
    }
    const words: Partial<Record<Language, string>> = {};
    for (const [key, value] of Object.entries(rest)) {
      const written = (LANGUAGES as readonly string[]).includes(key) ? textOf(value) : undefined;
      if (written === undefined) {
        store.problems.push({ index, id, rule: 'entry-invalid', message: `the key "${key}" of ${id} is not the words of a language (${LANGUAGES.join(', ')}: a string, or an array of lines)` });
        continue;
      }
      if (written.trim() !== '') words[key as Language] = written;
    }
    if (Object.keys(words).length === 0) {
      store.problems.push({ index, id, rule: 'words-missing', message: `${id} has no words in any language (${LANGUAGES.join(', ')})` });
      return;
    }
    if (isNoteId(id) && Object.values(words).some((written) => written.includes('\n'))) {
      store.problems.push({ index, id, rule: 'note-lines', message: `the note ${id} is written on more than one line: a note takes the line of its marker` });
    }
    store.comments.set(id, { id, words });
  });
  return store;
}

/** The words of a comment in a language, or in the first language it is written in; undefined without a comment. */
export function wordsOf(comment: Comment | undefined, language: Language): string | undefined {
  if (comment === undefined) return undefined;
  const written = comment.words[language];
  if (written !== undefined) return written;
  for (const other of LANGUAGES) {
    const words = comment.words[other];
    if (words !== undefined) return words;
  }
  return undefined;
}

/** The comments one source file takes. */
export interface CommentFile {
  /** Name of a declaration (`verifyClient`, `ClientResolver.findClient`) → the text of its JSDoc, without the comment markers. */
  docs: ReadonlyMap<string, string>;
  /** Note id → its words, on one line. */
  notes: ReadonlyMap<string, string>;
}

/** The comments file in one language, by what the code names. */
export class CommentIndex {
  /** Note id → its words, on one line. */
  readonly notes: ReadonlyMap<string, string>;
  private readonly docs = new Map<string, Map<string, string>>();

  constructor(
    store: CommentStore,
    readonly language: Language,
  ) {
    const notes = new Map<string, string>();
    for (const comment of store.comments.values()) {
      const words = wordsOf(comment, language);
      if (words === undefined) continue;
      const declaration = declarationOf(comment.id);
      if (declaration === undefined) {
        if (!words.includes('\n')) notes.set(comment.id, words.trim());
        continue;
      }
      const docs = this.docs.get(declaration.file) ?? new Map<string, string>();
      docs.set(declaration.name, words);
      this.docs.set(declaration.file, docs);
    }
    this.notes = notes;
  }

  /** The files (`root:module`) that have the words of a declaration. */
  files(): string[] {
    return [...this.docs.keys()];
  }

  /** The words of the declarations of a file (`root:module`), by name; undefined for a file without any. */
  docsOf(file: string): ReadonlyMap<string, string> | undefined {
    return this.docs.get(file);
  }

  /**
   * The comments a source file takes, given the files it reads the words of
   * its declarations from: its own, then the file it is a twin of. A
   * declaration takes the words of the first of them that has some for its
   * name.
   */
  fileOf(files: readonly string[]): CommentFile {
    const docs = new Map<string, string>();
    for (const file of files) {
      for (const [name, text] of this.docs.get(file) ?? []) {
        if (!docs.has(name)) docs.set(name, text);
      }
    }
    return { docs, notes: this.notes };
  }
}

/** The text of the words of a declaration as the JSDoc block it stands for; undefined for an empty text. */
export function jsDocOf(text: string | undefined, indent = ''): string | undefined {
  if (text === undefined || text.trim() === '') return undefined;
  const lines = text.split('\n');
  if (lines.length === 1) return `${indent}/** ${lines[0] as string} */`;
  return [`${indent}/**`, ...lines.map((line) => (line === '' ? `${indent} *` : `${indent} * ${line}`)), `${indent} */`].join('\n');
}

/** The first paragraph of the words of a declaration, as lines; none for a text that starts with a tag. */
export function firstParagraphOf(text: string | undefined): string[] {
  const paragraph: string[] = [];
  for (const raw of (text ?? '').split('\n')) {
    const line = raw.trim();
    if (line.startsWith('@')) break;
    if (line === '') {
      if (paragraph.length > 0) break;
      continue;
    }
    paragraph.push(line);
  }
  return paragraph;
}

/** A note marker of a source. */
export interface NoteMarker {
  id: string;
  /** The 1-based line of the marker. */
  line: number;
  indent: string;
}

/** The note markers of a source, in order. */
export function noteMarkersOf(source: string): NoteMarker[] {
  const markers: NoteMarker[] = [];
  if (!source.includes('// [^')) return markers;
  const lines = source.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const match = NOTE_MARKER.exec(lines[index] as string);
    if (match !== null) markers.push({ id: match[2] as string, line: index + 1, indent: match[1] as string });
  }
  return markers;
}

/**
 * The source with each note marker replaced by the words of its note, as a
 * line comment on the same line: every line keeps its number. A marker whose
 * note the comments file does not have stays as it is.
 */
export function withNotes(source: string, notes: ReadonlyMap<string, string>): string {
  if (notes.size === 0 || !source.includes('// [^')) return source;
  return source
    .split('\n')
    .map((line) => {
      const match = NOTE_MARKER.exec(line);
      const words = match === null ? undefined : notes.get(match[2] as string);
      return match === null || words === undefined || words === '' || words.includes('\n') ? line : `${match[1] as string}// ${words}`;
    })
    .join('\n');
}

/** The source without its note markers: the generated code has no comments file to name. */
export function withoutNoteMarkers(source: string): string {
  if (!source.includes('// [')) return source;
  return source
    .split('\n')
    .filter((line) => !NOTE_MARKER.test(line) && !/^[ \t]*\/\/ \[[a-z0-9-]+\]/.test(line))
    .join('\n');
}

/**
 * The source with the characters of its comments blanked and its line breaks
 * kept: the code alone, at the lines it is on. The map tells a change of a
 * declaration from a change of a comment inside it by this.
 */
export function withoutComments(source: string): string {
  const { comments } = tokenize(source, 0, source.length);
  if (comments.length === 0) return source;
  let text = '';
  let from = 0;
  for (const comment of comments) {
    text += source.slice(from, comment.start) + source.slice(comment.start, comment.end).replace(/[^\n]/g, ' ');
    from = comment.end;
  }
  return text + source.slice(from);
}
