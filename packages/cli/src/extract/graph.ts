/**
 * The graph of the functions: every function of the provider and its
 * libraries with what it calls, and every member of an interface it calls
 * with the places that implement it.
 *
 * `maronn-oidc explain` walks it from a step of the generated code down to the
 * functions of core and to the implementations of the stores, and back up from
 * a function to the steps, endpoints and features that use it. `graph` and
 * `--flow` read the calls of the steps from it.
 *
 * The relations are not in the text: a call through an interface
 * (`deps.accessTokenStore.set(…)`) and the object that implements it are told
 * by the types. The build of this package reads them with the TypeScript
 * compiler (scripts/collect.mjs, packages/code-graph) and writes the graph to
 * templates/graph.json, with the description of each function (functions.ts).
 * The CLI only reads that file, so it needs no compiler where it runs.
 */
import type { FunctionDescription } from './functions.js';

/** One function, with its relations. */
export interface FunctionCard extends FunctionDescription {
  /** The functions it calls or hands on as a callback, by id, in the order of the code. */
  calls: string[];
  /** The members of interfaces it calls (`hono:oidc-provider/store.ts#AccessTokenStorage.set`), by id, in the order of the code. */
  members?: string[];
  /** The functions that call this one, by id. */
  calledBy: string[];
}

/** One place that implements a member: a property or a method of an object literal. */
export interface MemberImplementation {
  /** `<root>:<module>#<owner>/<Type>.<member>`: the owner is the function or the constant that holds the object. */
  id: string;
  /** The function that holds the object, by id; absent for one a constant of the module holds. */
  function?: string;
  /** The file, `<root>:<module>`. */
  file: string;
  /** The first and the last line. */
  start: number;
  end: number;
  /** The functions and the members it calls, by id, in the order of the code. */
  calls?: string[];
}

/** A member of an interface the code calls. */
export interface MemberCard {
  /** `<root>:<module>#<Type>.<member>`. */
  id: string;
  type: string;
  member: string;
  /** What it does; empty without words of its own. */
  summary: string;
  package: string;
  module: string;
  line: number;
  implementations: MemberImplementation[];
  /** The functions that call it, by id. */
  calledBy: string[];
}

export interface CodeGraph {
  version: 1;
  /** Every function, by id. */
  functions: Record<string, FunctionCard>;
  /** Every member, by id. */
  members: Record<string, MemberCard>;
  /**
   * A step may run the function of a step of another endpoint, which its file
   * exports again: the id by the file of the step → the id of the function.
   */
  stepFunctions: Record<string, string>;
}

/** What the compiler tells of the functions (readRelations of packages/code-graph). */
export interface CodeRelations {
  /** The id of a function → the functions and the members it calls or hands on, in the order of the code. */
  relations: ReadonlyMap<string, readonly string[]>;
  members: ReadonlyMap<string, Omit<MemberCard, 'implementations' | 'calledBy'> & { implementations?: MemberImplementation[] }>;
  /** CodeGraph.stepFunctions. */
  stepFunctions: ReadonlyMap<string, string>;
}

/** Join the descriptions of the functions with their relations. An id of a function or a member the graph does not hold is left out. */
export function buildCodeGraph(descriptions: Readonly<Record<string, FunctionDescription>>, { relations, members, stepFunctions }: CodeRelations): CodeGraph {
  const graph: CodeGraph = { version: 1, functions: {}, members: {}, stepFunctions: Object.fromEntries([...stepFunctions].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) };
  const known = (id: string) => descriptions[id] !== undefined || members.has(id);
  for (const description of Object.values(descriptions)) {
    const targets = relations.get(description.id) ?? [];
    const called = targets.filter((id) => members.has(id));
    graph.functions[description.id] = {
      ...description,
      calls: targets.filter((id) => descriptions[id] !== undefined),
      ...(called.length === 0 ? {} : { members: called }),
      calledBy: [],
    };
  }
  for (const id of [...members.keys()].sort()) {
    const member = members.get(id) as MemberCard;
    graph.members[id] = {
      id,
      type: member.type,
      member: member.member,
      summary: member.summary,
      package: member.package,
      module: member.module,
      line: member.line,
      implementations: (member.implementations ?? []).map(({ calls, ...place }) => {
        const reached = (calls ?? []).filter(known);
        return { ...place, ...(reached.length === 0 ? {} : { calls: reached }) };
      }),
      calledBy: [],
    };
  }
  for (const card of Object.values(graph.functions)) {
    for (const id of card.calls) graph.functions[id]?.calledBy.push(card.id);
    for (const id of card.members ?? []) graph.members[id]?.calledBy.push(card.id);
  }
  for (const card of [...Object.values(graph.functions), ...Object.values(graph.members)]) card.calledBy.sort();
  return graph;
}

/** The functions named `name` (a bare name, `root:name`, or an id). */
export function findFunctions(graph: Pick<CodeGraph, 'functions'>, name: string): FunctionCard[] {
  const exact = graph.functions[name];
  if (exact) return [exact];
  const [root, bare] = name.includes(':') ? (name.split(':', 2) as [string, string]) : [undefined, name];
  return Object.values(graph.functions).filter((card) => card.name === bare && (root === undefined || card.package === root));
}

/** The name of a member as the code writes it: `AccessTokenStorage.set`. */
export function memberName(member: Pick<MemberCard, 'type' | 'member'>): string {
  return `${member.type}.${member.member}`;
}
