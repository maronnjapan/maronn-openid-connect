/**
 * The code the CLI generates (generated.ts) as the map shows it: every
 * generated function with the function of the apps it is made from, the
 * functions of the CLI that changed it and the lines they changed, and the
 * files the page opens for them.
 *
 * Only the generated files that hold a changed function are opened. The others
 * are the code of the apps as it is, so a name that goes to one of them goes
 * to the file of the apps instead.
 */
import { posix } from 'node:path';
import type { Cli } from './cli.js';
import { diffLines } from './changes.js';
import { matchInOrder } from './diff.js';
import { CLI_ROOT, GENERATED_ROOTS, type GeneratedCode } from './generated.js';
import type { CliEntry, FunctionEntry, GeneratedChange, GeneratedEntry, GeneratedMap, LinkTarget, SourceLinks } from './model.js';

/** Some lines of a list: the index of the first, and that of the line after the last. */
type Span = [number, number];

/** The names a line declares: `const { a, b: c } = …` → a, c. */
function declaredOn(line: string): string[] {
  const declared = /^\s*(?:const|let)\s+(?:\{([^}]*)\}|([\w$]+))\s*(?::[^=]*)?=/.exec(line);
  if (declared === null) return [];
  if (declared[2] !== undefined) return [declared[2]];
  return (declared[1] ?? '').split(',').map((part) => (part.split(':').at(-1) ?? '').trim()).filter((name) => name !== '');
}

/**
 * The places where the lines a function of the apps has (`app`) and the lines
 * the CLI wrote for it (`after`) differ, in the order of the code. `before` is
 * what the CLI was given: the code of the apps without its notes, so a note
 * the CLI leaves out is no change. A line in place of a declaration of the
 * same name (`const mutualTls = undefined;` for the call that gave it) is a
 * place of its own, apart from the steps removed beside it.
 *
 * @param appLine the line of the first of `app` in its file
 * @param afterLine the line of the first of `after` in its file
 */
export function changedPlaces(app: readonly string[], before: readonly string[], after: readonly string[], appLine: number, afterLine: number): GeneratedChange[] {
  const appOf = new Map<number, number>();
  for (const { op, a, b } of diffLines(app, before)) if (op === ' ') appOf.set(b as number, a as number);

  // A place goes on over the blank lines both have: which of them the diff pairs says nothing about the statements between them.
  const places: Array<{ removed: Span; added: Span }> = [];
  let open: { removed: Span; added: Span } | undefined;
  let [i, j] = [0, 0];
  for (const { op } of diffLines(before, after)) {
    if (op === ' ' && before[i]?.trim() !== '') open = undefined;
    if (op !== ' ' && open === undefined) places.push((open = { removed: [i, i], added: [j, j] }));
    if (op !== '+') i += 1;
    if (op !== '-') j += 1;
    if (op !== ' ' && open !== undefined) [open.removed[1], open.added[1]] = [i, j];
  }

  /** The span without the blank lines at its ends; an empty one stays where the span starts. */
  const trimmed = (lines: readonly string[], [from, to]: Span): Span => {
    let [first, last] = [from, to];
    while (first < last && lines[first]?.trim() === '') first += 1;
    while (last > first && lines[last - 1]?.trim() === '') last -= 1;
    return first === last ? [from, from] : [first, last];
  };
  const changes: GeneratedChange[] = [];
  const add = (removed: Span, added: Span) => {
    const [gone, come] = [trimmed(before, removed), trimmed(after, added)];
    if (gone[0] === gone[1] && come[0] === come[1]) return;
    // A place without a line in the apps is before the next line the CLI was given.
    const first = appOf.get(gone[0]) ?? app.length;
    const last = gone[0] === gone[1] ? first - 1 : (appOf.get(gone[1] - 1) ?? first);
    changes.push({ from: [appLine + first, appLine + last], to: [afterLine + come[0], afterLine + come[1] - 1] });
  };
  /** The end of the statement a line starts: the next blank line, or the end of the place. */
  const statementEnd = (lines: readonly string[], from: number, limit: number): number => {
    let end = from + 1;
    while (end < limit && lines[end]?.trim() !== '') end += 1;
    return end;
  };
  for (const { removed, added } of places) {
    const [gone, come] = [before.slice(...removed), after.slice(...added)].map((lines) => lines.map(declaredOn)) as [string[][], string[][]];
    let [x, y] = [removed[0], added[0]];
    for (const [a, b] of matchInOrder(gone, come, (one, other) => one.some((name) => other.includes(name)))) {
      const [from, to] = [removed[0] + a, added[0] + b];
      add([x, from], [y, to]);
      [x, y] = [statementEnd(before, from, removed[1]), statementEnd(after, to, added[1])];
      add([from, x], [to, y]);
    }
    add([x, removed[1]], [y, added[1]]);
  }
  return changes;
}

export interface GeneratedMapInput {
  cli: Pick<Cli, 'definition'>;
  generated: GeneratedCode;
  /** The functions of the apps and the packages, as the map holds them. */
  functions: Readonly<Record<string, FunctionEntry>>;
  /** The members of the interfaces of the map. */
  members: Readonly<Record<string, unknown>>;
  /** The text of every file of the apps and the packages, by id. */
  texts: ReadonlyMap<string, string>;
  /** The functions of the CLI as their JSDoc describes them, by id. */
  descriptions: Readonly<Record<string, { summary: string }>>;
}

export interface GeneratedView {
  map: GeneratedMap;
  /** The files the page opens for it, by id: those of the CLI, and the generated files that hold a function the CLI changed or wrote. */
  files: Map<string, { path: string; code: string }>;
  /** The names of those files and the declarations they go to. */
  links: Map<string, SourceLinks>;
}

/** The generated code as the map shows it (see the module comment). */
export function generatedMapOf(input: GeneratedMapInput): GeneratedView {
  const { generated, texts } = input;
  const files: GeneratedView['files'] = new Map();
  const open = (id: string): string => {
    const [root, module] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)];
    const code = generated.texts.get(id);
    if (code === undefined) throw new Error(`No text of ${id}`);
    // The generated files are on no disk: their path starts with their root, which tells Hono from Next.js.
    if (!files.has(id)) files.set(id, { path: posix.join(root === CLI_ROOT ? (generated.roots.find(({ name }) => name === root)?.directory ?? root) : root, module), code });
    return id;
  };
  const cli: Record<string, CliEntry> = {};
  for (const id of [...generated.cli.keys()].sort()) {
    const { name, root, module, start, end } = generated.cli.get(id) as { name: string; root: string; module: string; start: number; end: number };
    cli[id] = { id, name, summary: input.descriptions[id]?.summary ?? '', source: { file: open(`${root}:${module}`), start, end } };
  }

  const functions: Record<string, GeneratedEntry> = {};
  for (const [framework, root] of Object.entries(GENERATED_ROOTS)) {
    // The directory whose files Hono has too (its twin), from the directory the provider is generated into: `_oidc-provider` of Next.js.
    const definition = input.cli.definition.frameworks[framework];
    const [twin] = Object.keys(input.cli.definition.sources[definition?.source ?? '']?.twins ?? {});
    const provider = twin === undefined ? '' : `${posix.relative(definition?.root ?? '', twin)}/`;
    for (const entry of [...generated.generated.values()].filter((candidate) => candidate.root === root).sort((a, b) => (a.module === b.module ? a.start - b.start : a.module < b.module ? -1 : 1))) {
      const { id, name, module, start, end } = entry;
      const found: GeneratedEntry = { id, name, framework, path: module, key: `${module.startsWith(provider) ? module.slice(provider.length) : module}#${name}`, start, end };
      if (entry.source !== undefined) found.from = entry.source;
      if (entry.changedBy.length > 0) {
        found.changedBy = entry.changedBy;
        found.file = open(`${root}:${module}`);
        const source = entry.source === undefined ? undefined : input.functions[entry.source]?.source;
        if (source !== undefined && entry.before !== undefined) {
          const linesOf = (text: string | undefined, from: number, to: number) => (text ?? '').split('\n').slice(from - 1, to);
          found.changes = changedPlaces(linesOf(texts.get(source.file), source.start, source.end), entry.before.split('\n'), linesOf(generated.texts.get(found.file), start, end), source.start, start);
        }
      }
      functions[id] = found;
    }
  }

  // Where each line of a generated file the page does not open is in the file of the apps.
  const appLines = new Map<string, Map<number, number>>();
  const appLineOf = (file: string, source: string, line: number): number | undefined => {
    let lines = appLines.get(file);
    if (lines === undefined) {
      lines = new Map();
      for (const { op, a, b } of diffLines((texts.get(source) ?? '').split('\n'), (generated.texts.get(file) ?? '').split('\n'))) if (op === ' ') lines.set((b as number) + 1, (a as number) + 1);
      appLines.set(file, lines);
    }
    return lines.get(line);
  };
  /** A declaration as the page can open it, or undefined when it is in no file of the map. */
  const targetOf = (target: LinkTarget): LinkTarget | undefined => {
    const { function: named, member, ...place } = target;
    const own = files.has(place.file);
    const file = own || texts.has(place.file) ? place.file : generated.sources.get(place.file);
    if (file === undefined || (!own && !texts.has(file))) return undefined;
    const line = file === place.file ? place.line : place.kind === 'module' ? 1 : appLineOf(place.file, file, place.line);
    if (line === undefined) return undefined;
    const idOf = (id: string | undefined) => (id === undefined ? undefined : `${file}${id.slice(id.indexOf('#'))}`);
    const [functionId, memberId] = [idOf(named), idOf(member)];
    return {
      ...place, file, line,
      ...(functionId !== undefined && (cli[functionId] ?? functions[functionId] ?? input.functions[functionId]) !== undefined ? { function: functionId } : {}),
      ...(memberId !== undefined && input.members[memberId] !== undefined ? { member: memberId } : {}),
    };
  };
  const links: GeneratedView['links'] = new Map();
  for (const id of files.keys()) {
    const read = generated.links.get(id);
    if (read === undefined) continue;
    const targets: LinkTarget[] = [];
    const indexes = read.targets.map((target) => {
      const found = targetOf(target);
      return found === undefined ? undefined : targets.push(found) - 1;
    });
    const refs: number[] = [];
    for (let at = 0; at < read.refs.length; at += 4) {
      const index = indexes[read.refs[at + 3] as number];
      if (index !== undefined) refs.push(...read.refs.slice(at, at + 3), index);
    }
    links.set(id, { targets, refs });
  }
  return { map: { functions, cli }, files, links };
}
