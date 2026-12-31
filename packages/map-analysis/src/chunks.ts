/**
 * chunks.jsonl: the code cut into the pieces a search reads, one JSON object
 * a line, for a RAG outside this repository. A piece is one function, or one
 * place that implements a member of an interface (the `set` of a store in
 * db/kv/stores.ts). `text` is what to search; `links` names the pieces to
 * fetch with a hit.
 *
 * It holds the functions of the apps and the libraries (the map's), the
 * functions of the CLI, and, of the generated providers (generated.ts), only
 * the functions the CLI changed or wrote: the others are the code of the apps
 * as it is, and a search would find each twice. A link to one of those names
 * the function of the apps instead. Every id a link names has a line.
 */
import type { Implementation, MemberDoc } from '@maronn-openid-connect/code-graph';
import type { CatalogCard } from './cli.js';
import { CLI_ROOT, GENERATED_ROOTS, type CodeFunction, type GeneratedCode, type GeneratedFunction } from './generated.js';
import type { FunctionEntry, MapData } from './model.js';

export interface Chunk {
  /** The id of the function (`hono:oidc-provider/endpoints/token/pipeline.ts#token`), or of the implementation (`…/stores.ts#createProviderStores/AccessTokenStorage.set`). */
  id: string;
  kind: 'function' | 'implementation';
  /** core, experimental, google-login, hono, nextjs, cli, generated-hono or generated-nextjs: a search narrows to one with it, since Hono and Next.js hold nearly the same code. */
  root: string;
  /** The path of its file under the root. */
  file: string;
  /** Its first and its last line in that file. */
  start: number;
  end: number;
  /** What to search: its name, the steps it is or runs, what it does in words, and its code. */
  text: string;
  code: string;
  links: {
    /** The functions it calls or hands on. */
    calls: string[];
    /** The places that implement the members of interfaces it calls. */
    implementations: string[];
    /** The functions and the implementations that call it. */
    calledBy: string[];
    /** A generated function: the function of the apps it is made from (none for one the CLI writes itself). */
    generatedFrom?: string[];
    /** A generated function: the functions of the CLI that changed or wrote it. */
    changedBy?: string[];
  };
}

export interface ChunksInput {
  data: Pick<MapData, 'flows' | 'functions' | 'members'>;
  /** The text of every file of the apps and the libraries, by id. */
  texts: ReadonlyMap<string, string>;
  generated: GeneratedCode;
  /** The functions of the CLI as their JSDoc describes them, by id. */
  descriptions: Readonly<Record<string, Pick<CatalogCard, 'summary' | 'description'>>>;
}

/** A piece before its links are written: what it calls, by the ids of its own graph. */
interface Piece extends Omit<Chunk, 'links' | 'text'> {
  words: string[];
  relations: readonly string[];
  generated?: GeneratedFunction;
}

/** Whether a root is one provider: an app, or the code generated from it. A library is not: it runs in each. */
function isProvider(root: string): boolean {
  return Object.entries(GENERATED_ROOTS).some(([framework, generated]) => root === framework || root === generated);
}

/** The root of a file or of the id of what it holds. */
function rootOf(id: string): string {
  return id.slice(0, id.indexOf(':'));
}

/** Cut the code into chunks, sorted by id (see the module comment). */
export function chunksOf(input: ChunksInput): Chunk[] {
  const { data, generated } = input;
  // A member of a package is in both graphs: the apps implement it, and so may the generated code.
  const members: Record<string, MemberDoc> = { ...data.members };
  for (const [id, member] of generated.members) {
    const known = members[id];
    members[id] = known === undefined ? member : { ...known, implementations: [...(known.implementations ?? []), ...(member.implementations ?? [])] };
  }
  const steps = stepsByFunction(data.flows);
  const codeOf = (file: string, start: number, end: number) => {
    const text = input.texts.get(file) ?? generated.texts.get(file);
    if (text === undefined) throw new Error(`No text of ${file}`);
    return text.split('\n').slice(start - 1, end).join('\n');
  };

  /** What a function, a member or an implementation of a generated file is in the file of the apps it is made from. */
  const sourceOf = (id: string): string | undefined => {
    const hash = id.indexOf('#');
    const source = generated.sources.get(id.slice(0, hash));
    return source === undefined ? undefined : `${source}${id.slice(hash)}`;
  };

  const pieces = new Map<string, Piece>();
  const add = (piece: Piece) => pieces.set(piece.id, piece);
  const wordsOf = (entry: Pick<FunctionEntry, 'id' | 'name' | 'summary' | 'description' | 'spec'>, relations: readonly string[]) => [
    entry.name,
    ...(steps.get(entry.id) ?? relations.flatMap((id) => steps.get(id) ?? [])),
    entry.summary,
    ...(entry.description === undefined ? [] : [entry.description]),
    ...(entry.spec === undefined ? [] : [entry.spec.join(', ')]),
  ];
  for (const entry of Object.values(data.functions)) {
    if (entry.source === undefined) continue;
    const { file, start, end } = entry.source;
    const relations = [...entry.calls, ...(entry.members ?? [])];
    add({ id: entry.id, kind: 'function', root: entry.package, file: entry.module, start, end, code: codeOf(file, start, end), words: wordsOf(entry, relations), relations });
  }
  const placeOf = (fn: CodeFunction) => ({ id: fn.id, kind: 'function' as const, root: fn.root, file: fn.module, start: fn.start, end: fn.end, code: codeOf(`${fn.root}:${fn.module}`, fn.start, fn.end), relations: fn.relations });
  for (const fn of generated.cli.values()) {
    const description = input.descriptions[fn.id];
    add({ ...placeOf(fn), words: [fn.name, description?.summary ?? '', description?.description ?? ''] });
  }
  for (const fn of generated.generated.values()) {
    if (fn.changedBy.length === 0) continue;
    const source = fn.source === undefined ? undefined : data.functions[fn.source];
    add({ ...placeOf(fn), words: source === undefined ? [fn.name] : wordsOf(source, fn.relations.map((id) => sourceOf(id) ?? id)), generated: fn });
  }

  /** The line of a function or of an implementation: its own, else that of the code of the apps it is generated from as it is. */
  const lineOf = (id: string): string | undefined => {
    if (pieces.has(id)) return id;
    const source = sourceOf(id);
    return source !== undefined && pieces.has(source) ? source : undefined;
  };
  const addImplementation = (member: MemberDoc, { id, file, start, end, calls }: Implementation) => {
    // A place that implements several members has one line, in the words of the member its id names.
    if (pieces.has(id) && !id.replace(/~\d+$/, '').endsWith(`/${member.type}.${member.member}`)) return;
    const colon = file.indexOf(':');
    add({
      id, kind: 'implementation', root: file.slice(0, colon), file: file.slice(colon + 1), start, end, code: codeOf(file, start, end),
      words: [`${member.type}.${member.member}`, member.summary], relations: calls ?? [],
    });
  };
  // Those of the apps first: one of a generated file is the same code, unless the CLI wrote or changed what holds it.
  for (const member of Object.values(data.members)) for (const place of member.implementations ?? []) addImplementation(member, place);
  for (const member of generated.members.values()) {
    for (const place of member.implementations ?? []) {
      const changed = place.function !== undefined && (generated.generated.get(place.function)?.changedBy.length ?? 0) > 0;
      if (changed || lineOf(place.id) === undefined) addImplementation(member, place);
    }
  }

  const linesOf = (ids: Iterable<string>) => [...new Set([...ids].flatMap((id) => lineOf(id) ?? []))];
  /** The places that implement a member where a caller runs: Next.js never calls a store of the Hono app, nor the generated code one the apps have and it does not. */
  const implementationsOf = (id: string, caller: string) =>
    (members[id]?.implementations ?? [])
      .filter((place) => !isProvider(rootOf(caller)) || !isProvider(rootOf(place.file)) || rootOf(place.file) === rootOf(caller))
      .map((place) => place.id);
  // Who calls each function and each implementation, by the ids of its own graph: the apps call the apps, and the generated code the generated code.
  const calledBy = new Map<string, Set<string>>();
  const note = (caller: string, relations: readonly string[]) => {
    for (const id of relations) {
      for (const called of members[id] === undefined ? [id] : implementationsOf(id, caller)) {
        if (caller !== called) calledBy.set(called, (calledBy.get(called) ?? new Set()).add(caller));
      }
    }
  };
  for (const piece of pieces.values()) note(piece.id, piece.relations);
  // A generated function the CLI changed is also called by the generated functions and implementations without a line.
  for (const fn of generated.generated.values()) if (!pieces.has(fn.id)) note(fn.id, fn.relations);
  for (const member of generated.members.values()) for (const place of member.implementations ?? []) if (!pieces.has(place.id)) note(place.id, place.calls ?? []);

  return [...pieces.values()]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map(({ words, relations, generated: from, ...piece }) => ({
      ...piece,
      text: [...words.filter((word) => word !== ''), piece.code].join('\n'),
      code: piece.code,
      links: {
        calls: linesOf(relations.filter((id) => members[id] === undefined)).filter((id) => id !== piece.id),
        implementations: linesOf(relations.flatMap((id) => implementationsOf(id, piece.id))).filter((id) => id !== piece.id),
        calledBy: linesOf(calledBy.get(piece.id) ?? []).filter((id) => id !== piece.id).sort(),
        ...(from === undefined ? {} : { generatedFrom: from.source === undefined ? [] : [from.source], changedBy: from.changedBy }),
      },
    }));
}

/** The steps each function is the function of, in words (`[persist-access-token] アクセストークンのレコードを保存する — RFC 7662 §2.2`), by the id of the function. */
function stepsByFunction(flows: MapData['flows']): Map<string, string[]> {
  const steps = new Map<string, string[]>();
  for (const flow of Object.values(flows)) {
    for (const endpoint of flow.endpoints) {
      for (const step of endpoint.steps) {
        if (step.functionId === undefined) continue;
        const words = `[${step.id}] ${step.label}${step.spec === undefined ? '' : ` — ${step.spec}`}`;
        const known = steps.get(step.functionId) ?? [];
        if (!known.includes(words)) steps.set(step.functionId, [...known, words]);
      }
    }
  }
  return steps;
}

/** The chunks as the file holds them: one object a line. */
export function renderChunks(chunks: readonly Chunk[]): string {
  return chunks.map((chunk) => `${JSON.stringify(chunk)}\n`).join('');
}

/** The checks of chunks.jsonl (apps/map scripts/check-map.mjs): every id once, every id a link names has a line, and every line has code. */
export function checkChunks(chunks: readonly Chunk[]): string[] {
  const failures: string[] = [];
  const ids = new Set<string>();
  for (const chunk of chunks) {
    if (ids.has(chunk.id)) failures.push(`chunks.jsonl has two lines of ${chunk.id}`);
    ids.add(chunk.id);
    if (chunk.code.trim() === '') failures.push(`The line of ${chunk.id} in chunks.jsonl has no code`);
  }
  for (const chunk of chunks) {
    for (const [kind, targets] of Object.entries(chunk.links)) {
      for (const target of targets) if (!ids.has(target)) failures.push(`${chunk.id} links to ${target} (${kind}), which has no line in chunks.jsonl`);
    }
    if (chunk.root.startsWith('generated-') && chunk.kind === 'function' && (chunk.links.changedBy ?? []).length === 0) failures.push(`${chunk.id} is generated as the apps have it: chunks.jsonl holds it twice`);
  }
  if (!chunks.some((chunk) => chunk.root === CLI_ROOT)) failures.push('chunks.jsonl has no function of the CLI');
  return failures;
}
