/**
 * The comments file of the repository (packages/cli/src/extract/comments.ts),
 * as the analysis reads it.
 *
 * The code of the roots holds no prose. Its words are the entries of one
 * file (comments.json; extract.json names it), each with an id and its words
 * in each language. A statement names its words by a note marker
 * (`// [^id]`); the words of a member of an interface are the entry named
 * after it (`root:module#Type.member`). So before the files of a revision are
 * compiled, the markers of each are replaced by their words (notesOverlay):
 * the tree reads the comment above a statement as it always did, and the code
 * the map shows carries the words. The replacement keeps every line at its
 * number, so the lines of a tree, of a diff and of a measured reach stay the
 * lines of the file on disk.
 *
 * The map is built in one language (the one COMMENTS_LANG names, else
 * Japanese): an entry that is not written in it is read in a language it is
 * written in.
 *
 * A revision reads the comments file it had: the working tree from the disk,
 * the base of a pull request from git (changes.ts). A revision from before
 * the comments file has none, and its code still carries its comments. A
 * pull request that changes the comments file changes what the map says of
 * the source files that take the entries it changes (sourcePathsOf), so those
 * files are compared with the base like the files whose code changed.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { EXTRACTION_PATH, moduleOf, type ExtractionDefinition, type RootPlace } from '@maronn-openid-connect/code-graph';

/** The comments one source file takes, as the CLI reads them. */
export interface CommentFile {
  /** Name of a declaration (`verifyClient`, `ClientResolver.findClient`) → its text. */
  docs: ReadonlyMap<string, string>;
  /** Note id → its words, on one line. */
  notes: ReadonlyMap<string, string>;
}

/** The comments file in one language, as the CLI indexes it (CommentIndex). */
export interface CommentIndex {
  /** Note id → its words, on one line. */
  notes: ReadonlyMap<string, string>;
  /** The files (`root:module`) that have the words of a declaration. */
  files(): string[];
  /** The words of the declarations of a file (`root:module`), by name. */
  docsOf(file: string): ReadonlyMap<string, string> | undefined;
  /** The comments a source file takes, given the files it reads the words of its declarations from (its own, then its twin). */
  fileOf(files: readonly string[]): CommentFile;
}

/** What the analysis takes from the CLI to read the comments file. */
export interface CommentsReader {
  /** The language the comments are read in (`ja`, `en`). */
  language: string;
  /** The comments file, from its text, in that language. */
  indexOf(text: string): CommentIndex;
  /** The source with each note marker replaced by the words of its note, on the same line. */
  withNotes(source: string, notes: ReadonlyMap<string, string>): string;
  /** The ids of the note markers of a source. */
  noteIdsOf(source: string): string[];
}

/** The path of the comments file a definition names, from the root of the repository; undefined for a definition without one. */
export function commentsPathOf(definition: Pick<ExtractionDefinition, 'comments'>, cli = posix.dirname(EXTRACTION_PATH)): string | undefined {
  return definition.comments === undefined ? undefined : posix.normalize(posix.join(cli, definition.comments));
}

/** The files (`root:module`) a module reads the words of its declarations from: its own, then the one of its twin. */
export function commentFilesOf(roots: readonly RootPlace[], root: string, module: string): string[] {
  const files = [`${root}:${module}`];
  const place = roots.find((candidate) => candidate.name === root);
  for (const twin of place?.twins ?? []) {
    if (!module.startsWith(`${twin.directory}/`)) continue;
    const other = roots.find((candidate) => candidate.name === twin.root);
    if (other === undefined) continue;
    // The twin is named by the root that holds it: a file of core inside the Hono source is core's.
    const owner = moduleOf(roots, posix.join(other.directory, twin.path, module.slice(twin.directory.length + 1)));
    if (owner !== undefined) files.push(`${owner.root}:${owner.module}`);
  }
  return files;
}

/** The comments file of a revision, by module. */
export class Comments {
  private readonly files = new Map<string, CommentFile>();
  /** The comments file read; undefined for a revision without one. */
  readonly index: CommentIndex | undefined;

  /**
   * @param text the text of the comments file of the revision; undefined for a revision without one
   */
  constructor(
    private readonly roots: readonly RootPlace[],
    private readonly reader: CommentsReader,
    text: string | undefined,
  ) {
    this.index = text === undefined ? undefined : reader.indexOf(text);
  }

  /** The comments a module takes: the words of its declarations (its own, or those of its twin) and the notes; undefined for a revision without a comments file. */
  of(root: string, module: string): CommentFile | undefined {
    if (this.index === undefined) return undefined;
    const key = `${root}:${module}`;
    const known = this.files.get(key);
    if (known !== undefined) return known;
    const file = this.index.fileOf(commentFilesOf(this.roots, root, module));
    this.files.set(key, file);
    return file;
  }

  /** The text of a module with its note markers replaced by their words. */
  withNotes(_root: string, _module: string, text: string): string {
    if (this.index === undefined || !text.includes('// [^')) return text;
    return this.reader.withNotes(text, this.index.notes);
  }

  /** The words the comments file has for a declaration of a module (`Type.member`); undefined without any. */
  docOf(root: string, module: string, name: string): string | undefined {
    const text = this.of(root, module)?.docs.get(name);
    return text === undefined || text === '' ? undefined : text;
  }
}

/** The comments file of the working tree. */
export function workingTreeComments(repository: string, roots: readonly RootPlace[], reader: CommentsReader, definition: Pick<ExtractionDefinition, 'comments'>): Comments {
  const path = commentsPathOf(definition);
  return new Comments(roots, reader, path !== undefined && existsSync(join(repository, path)) ? readFileSync(join(repository, path), 'utf8') : undefined);
}

/** Every file of the roots a revision on disk has, with its root and module. */
function* rootFiles(repository: string, roots: readonly RootPlace[]): Generator<{ path: string; root: string; module: string }> {
  const seen = new Set<string>();
  const visit = function* (directory: string): Generator<{ path: string; root: string; module: string }> {
    for (const entry of readdirSync(join(repository, directory), { withFileTypes: true })) {
      const path = `${directory}/${entry.name}`;
      if (entry.isDirectory()) yield* visit(path);
      else if (entry.isFile() && !seen.has(path)) {
        seen.add(path);
        const place = moduleOf(roots, path);
        if (place !== undefined) yield { path, ...place };
      }
    }
  };
  for (const root of roots) if (existsSync(join(repository, root.directory))) yield* visit(root.directory);
}

/**
 * The files of the roots whose note markers the comments file gives words
 * to, with the words in place: absolute path → text, for the compiler to
 * read instead of the file on disk.
 */
export function notesOverlay(repository: string, roots: readonly RootPlace[], comments: Comments): Map<string, string> {
  const overlay = new Map<string, string>();
  for (const { path, root, module } of rootFiles(repository, roots)) {
    const text = readFileSync(join(repository, path), 'utf8');
    const noted = comments.withNotes(root, module, text);
    if (noted !== text) overlay.set(join(repository, path), noted);
  }
  return overlay;
}

/**
 * The source files of the working tree that a change of the comments file
 * changes the words of, from the root of the repository: the files whose
 * declarations take an entry that reads otherwise in `before` than in
 * `after` (their own, and the files of the twin directories that take the
 * entries of that one), and the files with a marker of a note that reads
 * otherwise. Their code stays as it is, and the map says something else of
 * them (changes.ts). None when either revision has no comments file: the code
 * of a revision without one carries its comments, and a change of them is a
 * change of the code.
 */
export function sourcePathsOf(repository: string, roots: readonly RootPlace[], reader: Pick<CommentsReader, 'noteIdsOf'>, before: Comments, after: Comments): string[] {
  if (before.index === undefined || after.index === undefined) return [];
  const notes = new Set<string>();
  for (const id of new Set([...before.index.notes.keys(), ...after.index.notes.keys()])) {
    if (before.index.notes.get(id) !== after.index.notes.get(id)) notes.add(id);
  }
  const files = new Set<string>();
  for (const file of new Set([...before.index.files(), ...after.index.files()])) {
    const [was, now] = [before.index.docsOf(file), after.index.docsOf(file)];
    const names = new Set([...(was?.keys() ?? []), ...(now?.keys() ?? [])]);
    if ([...names].some((name) => was?.get(name) !== now?.get(name))) files.add(file);
  }
  if (notes.size === 0 && files.size === 0) return [];
  const sources = new Set<string>();
  for (const { path, root, module } of rootFiles(repository, roots)) {
    if (commentFilesOf(roots, root, module).some((file) => files.has(file))) {
      sources.add(path);
      continue;
    }
    if (notes.size === 0) continue;
    const text = readFileSync(join(repository, path), 'utf8');
    if (text.includes('// [^') && reader.noteIdsOf(text).some((id) => notes.has(id))) sources.add(path);
  }
  return [...sources].sort();
}
