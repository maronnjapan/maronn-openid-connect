/**
 * The relations of the functions of a file, by the types: what every function
 * of the catalog calls (functions and members of interfaces) and every place
 * that implements a member. The build of the CLI writes them to
 * templates/graph.json, which `maronn-oidc explain` walks; the map reads the
 * same relations while it builds the flow trees.
 */
import type { Implementation } from './model.js';
import type { FileResolution, Reference } from './resolve.js';
import { SyntaxKind, type Node, type SourceFile } from './ts.js';
import { any, argumentsOf, calleeOf, choicesOf, endLine, is, isFunctionLike, isFunctionValue, lineAt, nameOf, startLine, walk } from './ast.js';

/** The top-level function declarations of a file the catalog reads, by name: `function` or `export function` at the start of a line, every signature of an overload set. */
export function catalogDeclarations(file: SourceFile): Map<string, Node[]> {
  const found = new Map<string, Node[]>();
  for (const statement of file.statements as readonly Node[]) {
    if (!is(statement, SyntaxKind.FunctionDeclaration)) continue;
    const name = nameOf(statement['name']);
    if (name === undefined) continue;
    const start = statement.getStart(file);
    const column = start - file.getPositionOfLineAndCharacter(lineAt(file, start) - 1, 0);
    if (column !== 0) continue;
    const modifiers = ((statement['modifiers'] as Node[] | undefined) ?? []).map((modifier) => modifier.kind);
    if (modifiers.includes(SyntaxKind.DefaultKeyword) || modifiers.includes(SyntaxKind.DeclareKeyword)) continue;
    const list = found.get(name) ?? [];
    list.push(statement);
    found.set(name, list);
  }
  return found;
}

/** The declaration of an overload set that has the body. */
export function implementationOf(declarations: readonly Node[]): Node | undefined {
  return [...declarations].reverse().find((declaration) => any(declaration)['body'] !== undefined) ?? declarations[declarations.length - 1];
}

/** What a call may run: its target or the function of its file it names, and the other sides of the choice its callee keeps. */
function calledAt(call: Node, { targets, others, locals }: Pick<FileResolution, 'targets' | 'others' | 'locals'>): Reference[] {
  const target = targets.get(call);
  const local = locals.get(call);
  return [...(target === undefined ? [] : [{ target }]), ...(local === undefined ? [] : [{ definition: local }]), ...(others.get(call) ?? [])];
}

/** What a definition calls when it runs (callsWhenRun). */
type RunResolution = Pick<FileResolution, 'targets' | 'others' | 'locals' | 'references' | 'iterations'>;

/**
 * The functions of the catalog and the members a definition calls when it
 * runs, by id, in the order of the code; a call of a function the frame
 * defines itself (`revokeConsentAndTokens(…)`) counts what that function
 * calls, and a callback counts where a standard collection operation runs it.
 */
export function callsWhenRun(definition: Node, resolution: RunResolution, seen: Set<Node> = new Set()): string[] {
  const calls: string[] = [];
  const add = (id: string) => {
    if (!calls.includes(id)) calls.push(id);
  };
  seen.add(definition);
  walk(definition, (inner) => {
    if (inner !== definition && isFunctionLike(inner)) return false;
    const callee = calleeOf(inner);
    if (callee === undefined) return true;
    // A function called where it is written: `const attempt = (async () => { … })()`.
    if (isFunctionLike(callee) && !seen.has(callee)) for (const id of callsWhenRun(callee, resolution, seen)) add(id);
    for (const reference of calledAt(inner, resolution)) for (const id of callsOfReference(reference, resolution, seen)) add(id);
    if (resolution.iterations.has(inner)) {
      for (const argument of argumentsOf(inner)) for (const id of callsOfValue(argument, resolution, seen)) add(id);
    }
    return true;
  });
  return calls;
}

/** What running a function by its name calls: the function of the catalog or the member it is, or what its own code calls. */
function callsOfReference({ target, definition }: Reference, resolution: RunResolution, seen: Set<Node>): string[] {
  if (definition !== undefined) return seen.has(definition) ? [] : callsWhenRun(definition, resolution, seen);
  return target.kind === 'untraceable' ? [] : [target.id];
}

/** What a function named or written as a value calls when it is called (callsOfReference); each side of a choice (`custom ?? defaultText`) may be the one. */
function callsOfValue(value: Node, resolution: RunResolution, seen: Set<Node>): string[] {
  return choicesOf(value).flatMap((choice) => {
    const references = isFunctionValue(choice) ? [{ definition: choice }] : (resolution.references.get(choice) ?? []);
    return references.flatMap((reference) => callsOfReference(reference, resolution, seen));
  });
}

/** What the implementation of a member calls (callsOfValue). */
export function implementationCalls(property: Node, resolution: RunResolution): string[] {
  const value = is(property, SyntaxKind.PropertyAssignment) || is(property, SyntaxKind.PropertyDeclaration)
    ? (property['initializer'] as Node)
    : is(property, SyntaxKind.ShorthandPropertyAssignment) ? (property['name'] as Node) : property;
  return [...new Set(callsOfValue(value, resolution, new Set()))];
}

/**
 * Everything a declaration calls or hands on, by id, in the order of the
 * code: the calls of its body and of the definitions inside it, the named
 * functions it gives as values (FileResolution.references), and what the
 * functions the module defines without a declaration
 * (`const encode = () => ...`) call when it calls them.
 */
export function relationsOf(declaration: Node, resolution: FileResolution, seen: Set<Node> = new Set()): string[] {
  const relations: string[] = [];
  const add = (id: string) => {
    if (!relations.includes(id)) relations.push(id);
  };
  const inside = (node: Node) => {
    for (let current: Node | undefined = node; current !== undefined; current = current.parent) if (current === declaration) return true;
    return false;
  };
  const follow = ({ target, definition }: Reference) => {
    if (target !== undefined) {
      if (target.kind !== 'untraceable') add(target.id);
    } else if (!seen.has(definition) && !inside(definition)) {
      for (const id of relationsOf(definition, resolution, seen)) add(id);
    }
  };
  seen.add(declaration);
  walk(declaration, (node) => {
    for (const reference of [...calledAt(node, resolution), ...(resolution.references.get(node) ?? [])]) follow(reference);
    return true;
  });
  return relations;
}

/** The statement at the top level of a file a node is in. */
function topLevelOf(node: Node): Node | undefined {
  let current: Node = node;
  while (current.parent !== undefined) {
    if (is(current.parent, SyntaxKind.SourceFile)) return current;
    current = current.parent;
  }
  return undefined;
}

/** The name of the top-level declaration a node is in: a function, or the constant whose value holds it. */
function ownerNameOf(node: Node): string | undefined {
  const top = topLevelOf(node);
  if (top === undefined) return undefined;
  if (is(top, SyntaxKind.VariableStatement)) {
    const declaration = (any(top['declarationList'] as Node)['declarations'] as Node[]).find((candidate) => candidate.pos <= node.pos && candidate.end >= node.end);
    return nameOf(any(declaration ?? top)['name']);
  }
  return nameOf(any(top)['name']);
}

/** One implementation of a file, with the members it implements (FileResolution.implementations). */
export interface FileImplementation extends Implementation {
  members: readonly [string, ...string[]];
}

/** The relations of the functions of a file (see the module comment). */
export interface FileGraph {
  /** The id of a function of the catalog → everything it calls or hands on (relationsOf), itself left out. */
  relations: Map<string, string[]>;
  implementations: FileImplementation[];
}

/**
 * Read the relations of a file whose calls are resolved.
 *
 * @param fileId `<root>:<module>`
 */
export function readFileGraph(file: SourceFile, fileId: string, resolution: FileResolution): FileGraph {
  const relations = new Map<string, string[]>();
  const functions = new Map<Node, string>();
  for (const [name, declarations] of catalogDeclarations(file)) {
    const id = `${fileId}#${name}`;
    const found: string[] = [];
    for (const declaration of declarations) {
      functions.set(declaration, id);
      for (const target of relationsOf(declaration, resolution)) if (target !== id && !found.includes(target)) found.push(target);
    }
    relations.set(id, found);
  }
  const counts = new Map<string, number>();
  const implementations: FileImplementation[] = [];
  for (const [property, members] of [...resolution.implementations].sort(([a], [b]) => a.pos - b.pos)) {
    const base = `${fileId}#${ownerNameOf(property) ?? 'module'}/${members[0].slice(members[0].indexOf('#') + 1)}`;
    const count = (counts.get(base) ?? 0) + 1;
    counts.set(base, count);
    const top = topLevelOf(property);
    const owner = top === undefined ? undefined : functions.get(top);
    const calls = implementationCalls(property, resolution);
    implementations.push({
      id: count === 1 ? base : `${base}~${count}`,
      members,
      ...(owner === undefined ? {} : { function: owner }),
      file: fileId,
      start: startLine(file, property),
      end: endLine(file, property),
      ...(calls.length === 0 ? {} : { calls }),
    });
  }
  return { relations, implementations };
}

/**
 * The places that implement each member: those that name it and, for a member
 * a value was handed over to (Resolver.handed), the places of the members it
 * came from.
 */
export function implementationsByMember(found: Iterable<FileImplementation>, handed: Iterable<ReadonlyMap<string, ReadonlySet<string>>>): Map<string, Implementation[]> {
  const own = new Map<string, Implementation[]>();
  for (const { members, ...implementation } of found) for (const member of new Set(members)) own.set(member, [...(own.get(member) ?? []), implementation]);
  const links = [...handed];
  const byMember = new Map<string, Implementation[]>();
  for (const member of new Set([...own.keys(), ...links.flatMap((map) => [...map.keys()])])) {
    const places = new Map<string, Implementation>();
    const from = new Set([member]);
    for (const source of from) {
      for (const place of own.get(source) ?? []) places.set(place.id, place);
      for (const map of links) for (const next of map.get(source) ?? []) from.add(next);
    }
    if (places.size > 0) byMember.set(member, [...places.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)));
  }
  return byMember;
}
