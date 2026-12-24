/**
 * The comments of the provider's code, kept outside the code.
 *
 * The code of the apps and the libraries carries no prose: what a function
 * does, what a member of an interface is for and what a statement is about
 * are written in a comments file, one per source file
 * (`apps/hono/src/x/y.ts` → `apps/hono/comments/x/y.ts.md`; extract.json
 * names the directory of each source and library). The code only names them:
 *
 *   - a function, a constant or a member of an interface is named by its own
 *     name: a section `## name` (`## Type.member` for a member) holds the text
 *     its JSDoc would hold, tags included
 *   - a statement is named by a note marker on the line above it,
 *     `// [^id]`, and the comments file holds the words on one line,
 *     `[^id]: words` (the footnote of Markdown)
 *
 * The function catalog, the step catalog, the provider map and the lints read
 * the words from the comments file. Where a reader takes the comment out of
 * the text of the code (the words of a statement in the map), the note
 * markers are replaced by their words first (withNotes): the replacement
 * keeps every line at its number, so the lines of the map stay the lines of
 * the file. The generated code carries neither: the generator removes the
 * note markers (withoutNoteMarkers).
 *
 * A comments file is read with the lines it has: a line that is `## name`
 * opens a section, a line that starts with `[^id]:` defines a note, and any
 * other line belongs to the text of the section above it.
 *
 * Like the rest of the extraction this reads text only, with no compiler.
 */

import { tokenize } from './tokens.js';

/** The comments of one source file. */
export interface CommentFile {
  /** Section name (`verifyClient`, `ClientResolver.findClient`) → the text of its JSDoc, without the comment markers. */
  docs: Map<string, string>;
  /** Note id → its words, on one line. */
  notes: Map<string, string>;
  /** The order of the file: each section with the ids of the notes defined under it ('' holds the notes above the first section). */
  sections: Array<{ name: string; notes: string[] }>;
}

/** The heading of a section: `## name`, or `## Type.member`. */
const SECTION = /^## ([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)?)[ \t]*$/;
/** The definition of a note: `[^id]: words`. */
const NOTE_DEFINITION = /^\[\^([A-Za-z0-9_-]+)\]:[ \t]*(.*)$/;
/** A note marker, alone on its line: `// [^id]`. */
const NOTE_MARKER = /^([ \t]*)\/\/ \[\^([A-Za-z0-9_-]+)\][ \t]*$/;

/** Read a comments file (see the module comment). */
export function parseComments(text: string): CommentFile {
  const file: CommentFile = { docs: new Map(), notes: new Map(), sections: [{ name: '', notes: [] }] };
  let lines: string[] = [];
  const close = () => {
    const section = file.sections[file.sections.length - 1] as { name: string; notes: string[] };
    while (lines.length > 0 && (lines[0] as string).trim() === '') lines.shift();
    while (lines.length > 0 && (lines[lines.length - 1] as string).trim() === '') lines.pop();
    if (section.name !== '') file.docs.set(section.name, lines.join('\n'));
    lines = [];
  };
  for (const line of text.split('\n')) {
    const section = SECTION.exec(line);
    if (section !== null) {
      close();
      file.sections.push({ name: section[1] as string, notes: [] });
      continue;
    }
    const note = NOTE_DEFINITION.exec(line);
    if (note !== null) {
      file.notes.set(note[1] as string, (note[2] as string).trim());
      (file.sections[file.sections.length - 1] as { notes: string[] }).notes.push(note[1] as string);
      continue;
    }
    lines.push(line.trimEnd());
  }
  close();
  return file;
}

/** The text of a section as the JSDoc block it stands for; undefined for an empty text. */
export function jsDocOf(text: string | undefined, indent = ''): string | undefined {
  if (text === undefined || text.trim() === '') return undefined;
  const lines = text.split('\n');
  if (lines.length === 1) return `${indent}/** ${lines[0] as string} */`;
  return [`${indent}/**`, ...lines.map((line) => (line === '' ? `${indent} *` : `${indent} * ${line}`)), `${indent} */`].join('\n');
}

/** The first paragraph of the text of a section, as lines; none for a text that starts with a tag. */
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
 * note the file does not define stays as it is.
 */
export function withNotes(source: string, notes: ReadonlyMap<string, string>): string {
  if (notes.size === 0 || !source.includes('// [^')) return source;
  return source
    .split('\n')
    .map((line) => {
      const match = NOTE_MARKER.exec(line);
      const words = match === null ? undefined : notes.get(match[2] as string);
      return match === null || words === undefined || words === '' ? line : `${match[1] as string}// ${words}`;
    })
    .join('\n');
}

/** The source without its note markers: the generated code has no comments file to name. */
export function withoutNoteMarkers(source: string): string {
  if (!source.includes('// [^')) return source;
  return source
    .split('\n')
    .filter((line) => !NOTE_MARKER.test(line))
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

/** The path of the comments file of a source file: the same path under the comments directory, with `.md` after the name. */
export function commentsPathOf(path: string): string {
  return `${path}.md`;
}
