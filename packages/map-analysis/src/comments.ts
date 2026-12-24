/**
 * The comments files of the roots (packages/cli/src/extract/comments.ts), as
 * the analysis reads them.
 *
 * The code of the roots holds no prose. A statement names its words by a
 * note marker (`// [^id]`) and the comments file of its source file holds
 * them; the words of a member of an interface are the section named after it
 * (`## Type.member`). So before the files of a revision are compiled, the
 * markers of each are replaced by their words (notesOverlay): the tree reads
 * the comment above a statement as it always did, and the code the map shows
 * carries the words. The replacement keeps every line at its number, so the
 * lines of a tree, of a diff and of a measured reach stay the lines of the
 * file on disk.
 *
 * A revision reads the comments files it had: the working tree from the
 * disk, the base of a pull request from git (changes.ts). A revision from
 * before the comments files has none, and its code still carries its
 * comments. A pull request that changes a comments file changes what the map
 * says of the source files that take it (sourcePathsOf), so those files are
 * compared with the base like the files whose code changed.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { moduleOf, type RootPlace } from './roots.js';

/** A comments file as the CLI reads it. */
export interface CommentFile {
  /** Section name (`verifyClient`, `ClientResolver.findClient`) → its text. */
  docs: ReadonlyMap<string, string>;
  /** Note id → its words, on one line. */
  notes: ReadonlyMap<string, string>;
}

/** What the analysis takes from the CLI to read the comments files. */
export interface CommentsReader {
  /** The path of the comments file of a source file under the comments directory (`x.ts` → `x.ts.md`). */
  commentsPathOf(path: string): string;
  parseComments(text: string): CommentFile;
  /** The source with each note marker replaced by the words of its note, on the same line. */
  withNotes(source: string, notes: ReadonlyMap<string, string>): string;
}

/** The paths the comments file of a module can be at, from the root of the repository: its own, then the one of its twin. */
export function commentsPathsOf(roots: readonly RootPlace[], reader: Pick<CommentsReader, 'commentsPathOf'>, root: string, module: string): string[] {
  const place = roots.find((candidate) => candidate.name === root);
  if (place === undefined) return [];
  const paths: string[] = [];
  if (place.comments !== undefined) paths.push(reader.commentsPathOf(posix.join(place.comments, module)));
  for (const twin of place.twins ?? []) {
    if (!module.startsWith(`${twin.directory}/`)) continue;
    const other = roots.find((candidate) => candidate.name === twin.root);
    if (other?.comments !== undefined) paths.push(reader.commentsPathOf(posix.join(other.comments, twin.path, module.slice(twin.directory.length + 1))));
  }
  return paths;
}

/**
 * The source files that can take the comments file at a path, from the root
 * of the repository: the file it is named after, and the files of the twin
 * directories that take the comments file of that one. A change of a
 * comments file is a change of what the map says of these files, though
 * their code stays as it is (changes.ts).
 */
export function sourcePathsOf(roots: readonly RootPlace[], reader: Pick<CommentsReader, 'commentsPathOf'>, path: string): string[] {
  const suffix = reader.commentsPathOf('');
  if (!path.endsWith(suffix)) return [];
  const sources = new Set<string>();
  for (const place of roots) {
    if (place.comments === undefined || !path.startsWith(`${place.comments}/`)) continue;
    const module = path.slice(place.comments.length + 1, path.length - suffix.length);
    sources.add(posix.join(place.directory, module));
    for (const other of roots) {
      for (const twin of other.twins ?? []) {
        if (twin.root === place.name && module.startsWith(`${twin.path}/`)) sources.add(posix.join(other.directory, twin.directory, module.slice(twin.path.length + 1)));
      }
    }
  }
  return [...sources].sort();
}

/** The comments files of a revision, by module. */
export class Comments {
  private readonly files = new Map<string, CommentFile | null>();

  /**
   * @param read the text of a file of the revision by its path from the root of the repository; undefined for a file it does not have
   */
  constructor(
    private readonly roots: readonly RootPlace[],
    private readonly reader: CommentsReader,
    private readonly read: (path: string) => string | undefined,
  ) {}

  /** The comments file of a module: its own, or the one of its twin; undefined when neither is there. */
  of(root: string, module: string): CommentFile | undefined {
    const key = `${root}:${module}`;
    const known = this.files.get(key);
    if (known !== undefined) return known ?? undefined;
    let file: CommentFile | undefined;
    for (const path of commentsPathsOf(this.roots, this.reader, root, module)) {
      const text = this.read(path);
      if (text === undefined) continue;
      file = this.reader.parseComments(text);
      break;
    }
    this.files.set(key, file ?? null);
    return file;
  }

  /** The text of a module with its note markers replaced by their words. */
  withNotes(root: string, module: string, text: string): string {
    if (!text.includes('// [^')) return text;
    const file = this.of(root, module);
    return file === undefined ? text : this.reader.withNotes(text, file.notes);
  }

  /** The text of a section of the comments file of a module (`Type.member`); undefined without one. */
  docOf(root: string, module: string, name: string): string | undefined {
    const text = this.of(root, module)?.docs.get(name);
    return text === undefined || text === '' ? undefined : text;
  }
}

/** The comments files of the working tree. */
export function workingTreeComments(repository: string, roots: readonly RootPlace[], reader: CommentsReader): Comments {
  return new Comments(roots, reader, (path) => (existsSync(join(repository, path)) ? readFileSync(join(repository, path), 'utf8') : undefined));
}

/**
 * The files of the roots whose note markers the comments files give words
 * to, with the words in place: absolute path → text, for the compiler to
 * read instead of the file on disk.
 */
export function notesOverlay(repository: string, roots: readonly RootPlace[], comments: Comments): Map<string, string> {
  const overlay = new Map<string, string>();
  const visit = (directory: string) => {
    for (const entry of readdirSync(join(repository, directory), { withFileTypes: true })) {
      const path = `${directory}/${entry.name}`;
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile()) {
        const place = moduleOf(roots, path);
        if (place === undefined) continue;
        const text = readFileSync(join(repository, path), 'utf8');
        const noted = comments.withNotes(place.root, place.module, text);
        if (noted !== text) overlay.set(join(repository, path), noted);
      }
    }
  };
  for (const root of roots) if (existsSync(join(repository, root.directory))) visit(root.directory);
  return overlay;
}
