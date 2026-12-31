/**
 * The map of the generated provider, from the CLI command down to the
 * functions of core: what `maronn-oidc explain` walks and what a viewer
 * draws.
 *
 * The map joins three things the CLI already has: the commands and the
 * features of the registry, the flow of a generation (flow/build.ts: the
 * endpoints, their steps and arrows) and the graph (extract/graph.ts: every
 * function with its role and its calls, every member of an interface with its
 * implementations). Of the graph it keeps what the steps reach: the function
 * of each step and, transitively, what those functions call, through the
 * implementations of the members the generated code has.
 */
import { isDbKind } from '../db.js';
import { findFunctions, type CodeGraph, type FunctionCard, type MemberCard, type MemberImplementation } from '../extract/graph.js';
import { identifiersIn } from '../extract/source.js';
import { readExtractionDefinition } from '../extract/templates.js';
import { providerCatalog, providerSource, stepFunctionId } from '../flow/build.js';
import type { FlowEndpoint, FlowStep, OpFlow } from '../flow/types.js';
import { generateProvider, outputPathOf, ownerOfSource } from '../generate.js';
import { enabledFeatureIds, FEATURE_CONFIG_KEYS, FEATURE_REGISTRY, featureKeyOf, type FeatureTier, type OidcFeatureConfig } from '../registry.js';

export interface MapCommand {
  name: string;
  usage: string;
  summary: string;
}

export interface MapFeature {
  id: string;
  tier: FeatureTier;
  summary: string;
  /** Whether the map's configuration generates the feature. */
  enabled: boolean;
  /** The flag that turns the feature on (--enable) or off (--disable) from the default set. */
  flag: string;
  /** The endpoints the feature adds, by id (in any configuration). */
  endpoints: string[];
  /** The npm packages its generated code imports (core is generated into the output, not installed). */
  packages: string[];
}

export interface OpMap {
  version: 2;
  /** The framework the modules are named for; absent when none was given. */
  framework?: string;
  commands: MapCommand[];
  frameworks: string[];
  features: MapFeature[];
  flow: OpFlow;
  /** The functions the steps of the flow reach, by id. */
  functions: Record<string, FunctionCard>;
  /** The members the steps of the flow reach, by id, with the implementations this generation has. */
  members: Record<string, MemberCard>;
}

export const MAP_COMMANDS: readonly MapCommand[] = [
  {
    name: 'generate',
    usage: 'maronn-oidc generate <framework> [--enable <features>] [--disable <features>] [--scope <scopes>] [--db <sql|kv>]',
    summary: 'Generate the provider: the endpoints below, one directory each, with one file per step',
  },
  {
    name: 'setup',
    usage: 'maronn-oidc setup <framework> [--entry <file>] [options of generate]',
    summary: 'Generate, then wire applyOidc() into an existing entry file (not for Next.js)',
  },
  {
    name: 'graph',
    usage: 'maronn-oidc graph [framework] [--detail steps] [--format json] [--flow <file>]',
    summary: 'Draw the endpoints and steps as boxes and arrows (Mermaid), or write the flow document',
  },
  {
    name: 'explain',
    usage: 'maronn-oidc explain [framework] [<endpoint>[/<step>] | fn <name>] [--depth <n>] [--callers] [--format json]',
    summary: 'Walk the map: the endpoints, the steps of one, the functions a step calls, a function and where it is used',
  },
];

export interface BuildOpMapOptions {
  flow: OpFlow;
  framework?: string;
  graph: CodeGraph;
  frameworks: string[];
}

/** The features of the registry, with the endpoints each adds (from the catalog of the provider). */
export function mapFeatures(flow: OpFlow): MapFeature[] {
  const endpointsOf = new Map<string, string[]>();
  for (const endpoint of providerCatalog().endpoints) {
    if (endpoint.feature === undefined) continue;
    endpointsOf.set(endpoint.feature, [...(endpointsOf.get(endpoint.feature) ?? []), endpoint.id]);
  }
  return FEATURE_REGISTRY.map((entry) => ({
    id: entry.id,
    tier: entry.tier,
    summary: entry.summary,
    enabled: flow.features[featureKeyOf(entry.id)] === true,
    flag: entry.tier === 'stable' ? `--disable ${entry.id}` : `--enable ${entry.id}`,
    endpoints: endpointsOf.get(entry.id) ?? [],
    packages: [...entry.packages],
  }));
}

/** The file an id names (`<root>:<module>#…`, or a file itself), in its parts. */
function fileOf(id: string): { root: string; module: string } {
  const file = id.split('#')[0] as string;
  const colon = file.indexOf(':');
  return { root: file.slice(0, colon), module: file.slice(colon + 1) };
}

/** The graph with only the implementations `keep` accepts. */
function withImplementations(graph: CodeGraph, keep: (file: { root: string; module: string }) => boolean): CodeGraph {
  const members = Object.fromEntries(
    Object.entries(graph.members).map(([id, member]) => {
      const implementations = member.implementations.filter(({ file }) => keep(fileOf(file)));
      return [id, { ...member, implementations }];
    }),
  );
  return { ...graph, members };
}

/**
 * The graph as one app source sees it (hono, or nextjs): each member with the
 * implementations of that source and of the libraries, whatever the
 * configuration.
 */
export function graphOfSource(graph: CodeGraph, source: string): CodeGraph {
  const sources = Object.keys(readExtractionDefinition().sources);
  return withImplementations(graph, ({ root }) => root === source || !sources.includes(root));
}

/** The db kind a file of an app is of (`db/kv/stores.ts`); undefined for a file every generation has. */
function dbKindOf(id: string): string | undefined {
  const { root, module } = fileOf(id);
  const framework = Object.values(readExtractionDefinition().frameworks).find(({ source }) => source === root);
  const owner = framework === undefined ? undefined : ownerOfSource(framework, module);
  return owner?.kind === 'db' ? owner.id : undefined;
}

/** What a flow document left out of a generation. */
interface LeftOut {
  /** The step files the output has not, by file id. */
  files: Set<string>;
  /** The file of a pipeline → what its code no longer calls: the functions of the steps that are gone, and those only their lines called. */
  calls: Map<string, Set<string>>;
}

/** The steps of the configuration of a flow its endpoints no longer have (`--flow`). */
function leftOutOf(flow: OpFlow, graph: CodeGraph, framework = 'hono'): LeftOut {
  const where = providerSource(framework);
  const catalog = providerCatalog(framework);
  const enabled = new Set(enabledFeatureIds(flow.features));
  const left: LeftOut = { files: new Set(), calls: new Map() };
  const functions: string[] = [];
  const kept: Record<string, string[]> = {};
  for (const { id, steps } of flow.endpoints) {
    const ids = steps.map((step) => step.id);
    const gone = catalog.steps.filter((step) => step.endpoint === id && !ids.includes(step.id) && (step.feature === undefined || enabled.has(step.feature)));
    const file = catalog.endpoints.find((endpoint) => endpoint.id === id)?.file;
    if (gone.length === 0 || file === undefined) continue;
    kept[id] = ids;
    functions.push(...gone.map((step) => stepFunctionId(step, where, graph)));
    left.calls.set(`${where.source}:${where.root}/${file.replace(/[^/]+$/, 'pipeline.ts')}`, new Set());
  }
  if (functions.length === 0) return left;
  const { files } = generateProvider({ framework, features: flow.features, scopes: flow.scopes, steps: kept, ...(flow.db === null ? {} : { db: flow.db }) });
  const written = new Map(files.map((file) => [file.source, file.content]));
  // A step another file still imports stays in the output (generate.ts).
  for (const id of functions) {
    const file = id.split('#')[0] as string;
    if (!written.has(file)) left.files.add(file);
  }
  for (const [pipeline, gone] of left.calls) {
    const names = identifiersIn(written.get(pipeline) ?? '');
    for (const card of Object.values(graph.functions)) {
      if (`${card.package}:${card.module}` !== pipeline) continue;
      for (const id of card.calls) if (!names.has(graph.functions[id]?.name ?? '')) gone.add(id);
    }
  }
  return left;
}

/**
 * The graph of one generation: each member with the implementations its output
 * has (those of the framework, the enabled features and the db kind) and those
 * of the packages it installs, and each function with the calls that stay in
 * the output. An app runs one db kind itself (apps/hono the in-memory store,
 * apps/nextjs the key-value store), and the output has the files of its own
 * kind in that place: a call of a function of the store is that of the
 * function of the same name there.
 */
export function graphOfGeneration(graph: CodeGraph, flow: OpFlow, framework = 'hono', left: LeftOut = leftOutOf(flow, graph, framework)): CodeGraph {
  const definition = readExtractionDefinition();
  const generated = definition.frameworks[framework];
  if (generated === undefined) throw new Error(`extract.json has no ${framework} framework`);
  const enabled = new Set(enabledFeatureIds(flow.features));
  const packages = new Set(FEATURE_REGISTRY.filter((entry) => enabled.has(entry.id)).flatMap((entry) => entry.packages));
  const kind = flow.db ?? 'memory';
  const has = ({ root, module }: { root: string; module: string }) => {
    const library = definition.libraries?.[root];
    if (library !== undefined) return library.package === undefined || packages.has(library.package);
    return root === generated.source && !left.files.has(`${root}:${module}`) && outputPathOf(generated, module, enabled, kind) !== undefined;
  };
  const stores = new Map(
    Object.values(graph.functions)
      .filter((card) => card.package === generated.source && dbKindOf(card.id) === kind)
      .map((card) => [card.name, card.id]),
  );
  /** What the code of a file calls in the output. */
  const inOutput = (ids: readonly string[], file: string) => [
    ...new Set(
      ids.flatMap((id) => {
        const of = dbKindOf(id);
        const placed = of === undefined || of === kind ? id : stores.get(graph.functions[id]?.name ?? '');
        return placed === undefined || !has(fileOf(placed)) || left.calls.get(file)?.has(placed) === true ? [] : [placed];
      }),
    ),
  ];
  const functions = Object.fromEntries(
    Object.entries(graph.functions).map(([id, { members, ...card }]) => {
      const file = `${card.package}:${card.module}`;
      const called = inOutput(members ?? [], file);
      return [id, { ...card, calls: inOutput(card.calls, file), calledBy: calledByOf(card, graph), ...(called.length === 0 ? {} : { members: called }) }];
    }),
  );
  const { members } = withImplementations(graph, has);
  for (const member of Object.values(members)) {
    member.implementations = member.implementations.map(({ calls, ...place }) => {
      const called = inOutput(calls ?? [], place.file);
      return { ...place, ...(called.length === 0 ? {} : { calls: called }) };
    });
  }
  return { ...graph, functions, members };
}

/** Every feature on: the whole provider, to say where a function is used whatever the configuration. */
export function everyFeature(): OidcFeatureConfig {
  return Object.fromEntries(FEATURE_CONFIG_KEYS.map((key) => [key, true])) as unknown as OidcFeatureConfig;
}

/** The features with some more on, and those they need. */
function withFeatures(features: OidcFeatureConfig, ids: readonly string[]): OidcFeatureConfig {
  const on = new Set(ids);
  for (const id of on) for (const needed of FEATURE_REGISTRY.find((entry) => entry.id === id)?.requires ?? []) on.add(needed);
  return { ...features, ...Object.fromEntries([...on].map((id) => [featureKeyOf(id), true])) };
}

/**
 * The generation a function is in: that of a map, in the framework of the
 * source of the function. A function the map leaves out is shown in the
 * nearest generation that has it: with the feature its file is of, with its
 * db kind, or in the framework its file is for (web/express.ts).
 */
function generationOf(card: FunctionCard, map: Pick<OpMap, 'flow' | 'framework' | 'functions'>): { flow: OpFlow; framework: string | undefined } {
  const definition = readExtractionDefinition();
  const library = definition.libraries?.[card.package]?.package;
  if (library !== undefined) {
    // The packages hold a directory for each feature; what is outside them is shared by the features that install the package.
    const users = FEATURE_REGISTRY.filter((entry) => entry.packages.includes(library)).map((entry) => entry.id);
    const own = users.filter((id) => card.module.startsWith(`${id}/`));
    const needed = own.length > 0 ? own : map.functions[card.id] === undefined ? users : [];
    return { flow: { ...map.flow, features: withFeatures(map.flow.features, needed) }, framework: map.framework };
  }
  const isApp = definition.sources[card.package] !== undefined && providerSource(map.framework).source !== card.package;
  const framework = isApp ? card.package : map.framework;
  const generated = definition.frameworks[framework ?? 'hono'];
  const owner = generated === undefined ? undefined : ownerOfSource(generated, card.module);
  if (owner?.kind === 'feature') return { flow: { ...map.flow, features: withFeatures(map.flow.features, [owner.id]) }, framework };
  if (owner?.kind === 'db') return { flow: { ...map.flow, db: isDbKind(owner.id) ? owner.id : null }, framework };
  const writes = (name: string) => {
    const of = definition.frameworks[name];
    return of?.source === card.package && outputPathOf(of, card.module, new Set(), 'memory') !== undefined;
  };
  return { flow: map.flow, framework: writes(framework ?? 'hono') ? framework : (Object.keys(definition.frameworks).find(writes) ?? framework) };
}

/** The graph as a function sees it in its generation (generationOf). */
export function graphOfFunction(graph: CodeGraph, card: FunctionCard, map: Pick<OpMap, 'flow' | 'framework' | 'functions'>): CodeGraph {
  const { flow, framework } = generationOf(card, map);
  const left = leftOutOf(map.flow, graph, framework);
  left.files.delete(`${card.package}:${card.module}`);
  return graphOfGeneration(graph, flow, framework, left);
}

/** The function itself, and, for one of a db kind, those the other kinds have in its place (`registerUser` of each db/<kind>/users.ts). */
function inPlaceOf({ id, name, package: root }: FunctionCard, graph: CodeGraph): string[] {
  const kind = dbKindOf(id);
  if (kind === undefined) return [id];
  const others = Object.values(graph.functions).filter((card) => card.package === root && card.name === name && ![undefined, kind].includes(dbKindOf(card.id)));
  return [id, ...others.map((card) => card.id)];
}

/** The functions that call a function: of one of a db kind also what calls the function another kind has in its place, since the app names those of the kind it runs. */
function calledByOf(card: FunctionCard, graph: CodeGraph): string[] {
  const [, ...others] = inPlaceOf(card, graph);
  return [...new Set([...card.calledBy, ...others.flatMap((id) => (graph.functions[id]?.calledBy ?? []).filter((caller) => dbKindOf(caller) === undefined))])].sort();
}

/** A node above a function or a member: a function that calls it, or a member whose implementation does. */
export type Caller = { id: string; card: FunctionCard } | { id: string; member: MemberCard; implementations: MemberImplementation[] };

/**
 * The callers of a function or a member, by id: the functions, then the members
 * whose implementations call it. A place that implements several members is
 * under those the code calls.
 */
export function callersOf(id: string, graph: CodeGraph): Caller[] {
  const own = graph.functions[id];
  const callers = own === undefined ? (graph.members[id]?.calledBy ?? []) : calledByOf(own, graph);
  const functions = callers.flatMap((caller) => {
    const card = graph.functions[caller];
    return card === undefined ? [] : [{ id: caller, card }];
  });
  const [, ...others] = own === undefined ? [id] : inPlaceOf(own, graph);
  const members = Object.values(graph.members).flatMap((member) => {
    const implementations = member.implementations.filter(({ calls, file }) => calls?.includes(id) === true || (dbKindOf(file) === undefined && calls?.some((called) => others.includes(called)) === true));
    return implementations.length === 0 ? [] : [{ id: member.id, member, implementations }];
  });
  const called = new Set(Object.values(graph.members).flatMap((member) => member.implementations.flatMap((implementation) => implementation.calls ?? [])));
  const shown = members.filter(({ member }) => member.calledBy.length > 0 || called.has(member.id));
  const covered = new Set(shown.flatMap(({ implementations }) => implementations.map((implementation) => implementation.id)));
  return [...functions, ...members.filter((caller) => shown.includes(caller) || caller.implementations.some((implementation) => !covered.has(implementation.id)))];
}

/** Split the ids an implementation calls into the functions and the members. */
export function callsOfImplementation(implementation: MemberImplementation, graph: Pick<CodeGraph, 'functions' | 'members'>): { calls: string[]; members: string[] } {
  const calls = implementation.calls ?? [];
  return { calls: calls.filter((id) => graph.functions[id] !== undefined), members: calls.filter((id) => graph.members[id] !== undefined) };
}

const byId = <T>(found: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(found).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

/**
 * What is reached from some functions and members: themselves and,
 * transitively, what the functions call and what the implementations of the
 * members call. The implementations of a member are at the depth of the member.
 */
export function reachedFrom(
  graph: Pick<CodeGraph, 'functions' | 'members'>,
  from: Iterable<string>,
  depth = Number.POSITIVE_INFINITY,
): Pick<CodeGraph, 'functions' | 'members'> {
  const functions: Record<string, FunctionCard> = {};
  const members: Record<string, MemberCard> = {};
  let frontier = [...new Set(from)];
  for (let level = 0; frontier.length > 0 && level <= depth; level += 1) {
    const next: string[] = [];
    for (const id of frontier) {
      const card = graph.functions[id];
      const member = graph.members[id];
      if (card !== undefined && functions[id] === undefined) {
        functions[id] = card;
        next.push(...card.calls, ...(card.members ?? []));
      } else if (member !== undefined && members[id] === undefined) {
        members[id] = member;
        next.push(...member.implementations.flatMap((implementation) => implementation.calls ?? []));
      }
    }
    frontier = next;
  }
  return { functions: byId(functions), members: byId(members) };
}

/** The ids a step starts from: its function and what that calls. */
export function stepRoots(step: FlowStep): string[] {
  return [...(step.functionId === undefined ? [] : [step.functionId]), ...step.calls, ...(step.members ?? [])];
}

/** Build the map (see the module comment). */
export function buildOpMap(options: BuildOpMapOptions): OpMap {
  const roots = options.flow.endpoints.flatMap((endpoint) => endpoint.steps.flatMap(stepRoots));
  return {
    version: 2,
    ...(options.framework === undefined ? {} : { framework: options.framework }),
    commands: [...MAP_COMMANDS],
    frameworks: [...options.frameworks],
    features: mapFeatures(options.flow),
    flow: options.flow,
    ...reachedFrom(graphOfGeneration(options.graph, options.flow, options.framework), roots),
  };
}

/** Where a function is used in the provider: a step whose function it is, or whose code calls it. */
export interface StepUse {
  endpoint: FlowEndpoint;
  step: FlowStep;
  /** 'function': the card is the step's own function; 'call': the step's function calls it. */
  as: 'function' | 'call';
  /** The member whose implementation calls it, when the step's function calls that member and not the card. */
  through?: MemberCard;
  /** The framework whose flow the use was found in; absent for the flow of the hono source. */
  framework?: string;
}

/** The steps of a flow that use each function, by function id. */
export function stepUses(flow: OpFlow, graph: CodeGraph, framework?: string): Map<string, StepUse[]> {
  const uses = new Map<string, StepUse[]>();
  const add = (id: string, use: StepUse) => uses.set(id, [...(uses.get(id) ?? []), use]);
  const tag = framework === undefined ? {} : { framework };
  const { members } = graphOfSource(graph, providerSource(framework).source);
  for (const endpoint of flow.endpoints) {
    for (const step of endpoint.steps) {
      if (step.functionId !== undefined) add(step.functionId, { endpoint, step, as: 'function', ...tag });
      const called = new Set(step.calls);
      for (const id of called) add(id, { endpoint, step, as: 'call', ...tag });
      for (const member of (step.members ?? []).flatMap((id) => members[id] ?? [])) {
        for (const id of member.implementations.flatMap((implementation) => implementation.calls ?? [])) {
          if (graph.functions[id] === undefined || called.has(id)) continue;
          called.add(id);
          add(id, { endpoint, step, as: 'call', through: member, ...tag });
        }
      }
    }
  }
  return uses;
}

/** An endpoint of the flow by id, or an error that lists the ids. */
export function endpointOf(flow: OpFlow, id: string): FlowEndpoint {
  const endpoint = flow.endpoints.find((candidate) => candidate.id === id);
  if (endpoint === undefined) {
    throw new Error(
      `Unknown endpoint "${id}". Endpoints of this configuration: ${flow.endpoints.map((e) => e.id).join(', ')}`,
    );
  }
  return endpoint;
}

/** A step of an endpoint by id, or an error that lists the ids. */
export function stepOf(endpoint: FlowEndpoint, id: string): FlowStep {
  const step = endpoint.steps.find((candidate) => candidate.id === id);
  if (step === undefined) {
    throw new Error(
      `Unknown step "${id}" of endpoint "${endpoint.id}". Steps of this endpoint: ${endpoint.steps.map((s) => s.id).join(', ')}`,
    );
  }
  return step;
}

/** The one card a name refers to, or an error that lists the candidates (or says there is none). */
export function functionOf(graph: CodeGraph, name: string): FunctionCard {
  const found = findFunctions(graph, name);
  if (found.length === 1) return found[0] as FunctionCard;
  if (found.length === 0) {
    throw new Error(`Unknown function "${name}". Name an exported function of core, experimental, google-login or of the apps (fn <name>, fn <root>:<name>)`);
  }
  throw new Error(
    `"${name}" names ${found.length} functions: ${found.map((card) => card.id).join(', ')}. Name one with fn <root>:<name> or its id`,
  );
}
