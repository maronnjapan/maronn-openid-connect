/**
 * The data the OIDC Provider Map reads: what the analysis writes and apps/map
 * shows. This module has no code and imports only the types of the relations
 * (packages/code-graph), so the page can import its types
 * (`@maronn-openid-connect/map-analysis/model`).
 *
 * Two layers:
 *
 * - data/map.json (MapData): the endpoints, the cards of the functions, the
 *   members of the interfaces, the features and, in the map of a pull
 *   request, its changes. No tree.
 * - data/functions/<hash>.json (FrameFile): one frame each, a function or an
 *   endpoint body, with its flow tree; for a changed one, its tree before the
 *   change and the diff of the two. The page reads one when it opens the
 *   frame.
 */
import type { CallTarget, MemberDoc } from '@maronn-openid-connect/code-graph/model';

export type { CallTarget, Implementation, MemberDoc } from '@maronn-openid-connect/code-graph/model';

// ---------------------------------------------------------------------------
// The flow of the generated provider (packages/cli: flow/types.ts, explain/map.ts)

export type StepKind = 'parse' | 'resolve' | 'validate' | 'decide' | 'dispatch' | 'issue' | 'persist' | 'transform' | 'respond';

export type FunctionKind = StepKind | 'other';

export interface FlowEdge {
  from: string;
  to: string;
  label?: string;
  kind: 'flow' | 'branch' | 'error';
}

export interface FlowStep {
  id: string;
  label: string;
  kind: StepKind;
  spec?: string;
  function: string;
  /** The card of the step's function; absent for Next.js, whose step is a block of a Route Handler. */
  functionId?: string;
  /** The functions the step's function calls, by id. */
  calls: string[];
  /** The members of interfaces it calls, by id (MapData.members names what implements each). */
  members?: string[];
  consumes: string[];
  produces: string[];
  /** The OidcFeatureConfig key of the feature that adds the step (refreshToken); absent for every provider. */
  feature?: string;
  removable: boolean;
  module?: string;
}

export interface FlowEndpoint {
  id: string;
  label: string;
  /** What the endpoint does (the JSDoc of its endpoint.ts). */
  summary?: string;
  path: string;
  methods: string[];
  layer: 'api' | 'browser' | 'metadata';
  group: { id: string; label: string };
  spec?: string;
  feature?: string;
  rearrangeable: boolean;
  /** The file of the endpoint under the root of its framework (endpoints/token/pipeline.ts, _oidc-provider/endpoints/token/pipeline.ts). */
  module?: string;
  /** The source file implementing the endpoint, a key of MapData.sources. */
  source?: string;
  steps: FlowStep[];
  edges: FlowEdge[];
  /** The frame the trace of the endpoint starts from: an endpoint body (`endpoint:token`) or a function. */
  root: string;
}

export interface OpFlow {
  version: 2;
  features: Record<string, boolean>;
  scopes: string[];
  db: string | null;
  endpoints: FlowEndpoint[];
  edges: FlowEdge[];
}

export interface MapFeature {
  id: string;
  tier: 'stable' | 'experimental' | 'extension';
  summary: string;
  enabled: boolean;
  flag: string;
  endpoints: string[];
  packages: string[];
}

export interface MapCommand {
  name: string;
  usage: string;
  summary: string;
}

// ---------------------------------------------------------------------------
// Flow trees

/**
 * call: a call of a function of the catalog, of a member of an interface of
 * the roots, or a call the types do not say the target of (untraceable);
 * action: a statement that calls none of those; if, switch, loop (a loop
 * statement, or a callback a call runs, `items.map((x) => f(x))`), try and
 * cond-expr (`?:`, `??`, `||`, `&&` and the logical assignments, with a call
 * in an arm) branch; return and throw end the frame; end is the end of the
 * body reached without a return; block is a step of a pipeline: the
 * statement that calls its function and those up to the next step.
 */
export type NodeKind = 'call' | 'action' | 'if' | 'switch' | 'loop' | 'try' | 'cond-expr' | 'return' | 'throw' | 'block' | 'end';

/** A step a node is: a block of a pipeline, or a call of the step's function. */
export interface StepMark {
  id: string;
  label: string;
  /** The id of the feature that owns it (`refresh-token`). */
  feature?: string;
  spec?: string;
}

/** One side of a decision, with the nodes that run on it. */
export interface Branch {
  /** true / false, nullish / defined, c0 c1 ... / default, body / skip, try / catch / finally. */
  key: string;
  /** The side in words: 成立, 不成立, null または undefined, 値あり, case 'a', 例外が起きたとき, ... */
  label: string;
  nodes: TreeNode[];
  /** Where the side goes, in words: the step its first call is (`authorization_code グラントを検証する へ`). */
  toward?: string;
  /** finally: runs whichever side was taken; not a side to choose. */
  always?: boolean;
  /** A case that runs on into the next one. */
  fallsThrough?: boolean;
}

/**
 * One node of a flow tree. Its id is its position under its parent
 * (`s3` the fourth statement of the body, `s3t0` the first of its true side,
 * `s3i0` the first call evaluated before it, `s5c1s0`, `s2h0`, ...), so it
 * is the same in every build of the same code.
 */
export interface TreeNode {
  id: string;
  kind: NodeKind;
  /** The first and the last line (1-based, inclusive) of the file it takes, its comments and blank lines above it included. */
  lines: [number, number];
  /** The code, on one line and shortened: `parseTokenRequest(c)`, `if (!client)`, `return respondToken(…)`. */
  code: string;
  /** What it does in words, when there is something to say beyond the code. */
  text?: string;
  /** Where the words come from: the comment above it, the JSDoc of what it calls (the description of a step), or the code itself. */
  from?: 'comment' | 'doc' | 'code';
  target?: CallTarget;
  /** The calls (and the branching expressions) evaluated before the node itself: arguments, a condition, a header. */
  pre?: TreeNode[];
  /** The sides of a decision; for a loop body and skip, for a try try / catch / finally. */
  branches?: Branch[];
  /** A decision: the code a choice of it is named by (`exchanged`, `refreshTokenRequest`, `kind`). */
  subject?: string;
  /**
   * if: guard, a side that ends at once (`if (!x) throw ...`); optional, both
   * sides meet at once and the taken side calls nothing (`if (x) a.b = x`);
   * fork, any other.
   */
  form?: 'guard' | 'optional' | 'fork';
  /** cond-expr: the operator (`??`, `||`, `&&`, `?:`, `??=`, `||=`, `&&=`). */
  operator?: string;
  step?: StepMark;
  /** The id of the feature a block belongs to (`refresh-token`). */
  feature?: string;
  /**
   * A decision that reads a value a block of a feature produces: with the
   * feature off the block is gone, the value is undefined and only `side`
   * remains. `block`: the id of that block in the frame. `passed`: on a
   * tree fitted to a request (traced.ts fitTree), that block let the
   * request pass and the request took `side`: only `side` remains though
   * the feature is on.
   */
  absent?: { feature: string; side: string; block?: string; passed?: true };
  /**
   * A block of a step of a feature that the request a tree is fitted to
   * passed through (traced.ts fitTree): left out like a block of a feature
   * that is off. Only on the copy the reading of a request makes, never in
   * the data of the map.
   */
  passed?: true;
  /** return / throw inside a callback: it ends the callback, not the frame. */
  local?: boolean;
  /** throw: the error, `TokenError(invalid_client)`. */
  error?: string;
  /** throw: it throws again what its catch caught. */
  rethrow?: boolean;
  /**
   * return: what it hands back, when that is nothing of the function's own.
   * `nothing`: no value, `undefined`, `null`, `void 0`, a parameter of the
   * function as it came (one the function never writes to), or an object
   * literal with no member or whose members and spreads are all such
   * (`{}`, `{ ...params }`). `call`: the
   * result of the last call of what it evaluates first (`pre`), as it is
   * (`return g(x)`, `return await g(x)`): nothing when that call handed back
   * nothing. A step of a feature that ends at such a return let the request
   * pass (traced.ts passedSteps).
   */
  returns?: 'nothing' | 'call';
}

/** A frame: the tree of a function or of an endpoint body. */
export interface FlowTree {
  /** A function id (`core:client-auth.ts#verifyClientSecret`) or an endpoint body (`endpoint:token`). */
  id: string;
  /** verifyClientSecret, or `POST /token`. */
  name: string;
  /** The declaration as code: `verifyClientSecret(client, secret)`. */
  signature: string;
  /** The source of the file (a key of MapData.sources), `core:client-auth.ts`. */
  file: string;
  /** The lines of the whole frame, its JSDoc included. */
  lines: [number, number];
  /** The lines of the declaration up to the brace that opens the body: a change there is a change of the start. */
  head: [number, number];
  nodes: TreeNode[];
  /**
   * The members of interfaces the frame implements in an object literal it
   * returns (a store, a resolver): the lines of each implementation, and what
   * it calls (functions of the catalog and members, by id, the functions the
   * frame defines itself followed into).
   */
  implements?: Array<{ member: string; lines: [number, number]; calls?: string[] }>;
  /** The other functions and members the frame reaches: called inside the definitions it makes (nested functions, methods), or given as values. They do not run where the frame runs. */
  deferred?: string[];
  /** A tree made from the endpoint's handlers, with no lines of its own. */
  synthetic?: boolean;
}

/**
 * A choice of the sides of the decisions, by key. A key is `<frame>.<node>`:
 * the frame is the chain of call nodes from the root frame that opened it,
 * joined with dots, and is left out (with its dot) for the root frame.
 *
 * On a call node, the side `fails` says that the call throws there: the call
 * runs, the rest of its list does not, and the failure goes up to the
 * innermost `try` with a `catch` around it in that frame (or ends the frame).
 */
export type Decisions = Record<string, string>;

/** A choice the page offers ready-made (よく使う選択). */
export interface Selection {
  /** exit: how the frame ends; step: the way into a step; change: the way to a change; failure: a failure that ends it. */
  kind: 'exit' | 'step' | 'change' | 'failure';
  /** The labels that tell it apart (`exchanged: 成立`), or the step's label. */
  name: string;
  /** Where it leads, in words (`→ return respondToken(…)`). */
  note?: string;
  decisions: Decisions;
  /** The frames to open, by key. For a failure, each of their calls is decided `fails` (Decisions). */
  frames?: string[];
  /** The node it leads to, `<frame>.<node>` as a decision key. */
  target: string;
  /** For a failure: what fails, and the function that throws it (its id and name). */
  failure?: { error: string; from: string; name: string };
}

export interface FrameFile {
  version: 4;
  tree: FlowTree;
  selections: Selection[];
  change?: FrameChange;
}

/**
 * data/requests/<hash>.json: what the request cases (packages/test-catalog
 * src/scenarios) do at a root (an endpoint body), found by running each on
 * the live OP at the build (packages/live-op, a fresh workspace each) and
 * following its trace through the trees (traced.ts followTrace): the
 * ready-made ways each case's request took, and for each way the cases
 * that take it, so the flow view prepares a request that takes the way
 * chosen by preparing one of those cases on the reader's workspace.
 */
export interface RootRequests {
  version: 4;
  /** The root the ways are of, by frame id. */
  root: string;
  /** The source of the OP that ran them (`hono`: express and fastify, generated from it, share its roots). */
  source: string;
  /** The endpoint of the source, by id. */
  endpoint: string;
  /** The ways a case's request took, in the order of the ways. */
  ways: WayRequests[];
  /** The cases of the endpoint as the build ran them, in the order of the cases. */
  cases: CaseRun[];
}

/** A ready-made way of a root (a Selection, found by its kind and target) and the cases whose request took it. */
export interface WayRequests {
  /** The way (EndpointCase.id of the test catalog). */
  id: string;
  kind: Selection['kind'];
  name: string;
  /** Selection.target. */
  target: string;
  /** The ids of the cases (RequestScenario.id) whose request took it, in the order of the cases. */
  scenarios: string[];
}

/** A request case as the build ran it on the live OP: what the OP answered and the ways its request took. */
export interface CaseRun {
  /** RequestScenario.id. */
  id: string;
  status?: number;
  /** The OAuth error of the response. */
  error?: string;
  /** The ways (WayRequests.id) its request took: the way it ended by and the steps it went through. */
  ways: string[];
  /** Whether the request ran the root (a request a router or middleware answered did not). */
  rootRan: boolean;
  /** Where the walk of its trace disagreed with what it ran (traced.ts walkMismatches), on the whole trees or on the trees fitted to the request (traced.ts fitTrace), and a walk on the fitted trees that ends elsewhere; none expected. */
  mismatches: number;
  /** How many decisions the walk took on an assumed side (the rules could not read them). */
  assumed: number;
}

/** A parameter a request sends: in its query, as a field of its form body, or as a top-level member of its JSON body. */
export interface RequestParam {
  name: string;
  value: string;
  in: 'query' | 'form' | 'json';
}

/** What a request run on the live OP read and wrote of the records it holds (packages/live-op store.ts). */
export interface StoreAccess {
  /** The records it read, the first read of each, in the order read (`key` absent for a collection it went through whole, `member` the key looked up inside a record that is a Map itself: a user's consent to a client); not those it wrote before reading them. */
  read: Array<{ collection: string; key?: string; member?: string; found: boolean }>;
  /** The records it added, changed (with the top-level fields whose values changed) or removed, as plain JSON. */
  wrote: Array<{ collection: string; key: string; change: 'added' | 'changed' | 'removed'; value?: unknown; before?: unknown; fields?: string[] }>;
}

// ---------------------------------------------------------------------------
// The index

/** A function of the catalog (packages/cli extract/functions.ts), with what the analysis found in its tree. */
export interface FunctionEntry {
  id: string;
  /** The feature that owns this implementation; never inherited from callers. */
  feature?: string;
  name: string;
  package: string;
  module: string;
  line: number;
  exported: boolean;
  kind: FunctionKind;
  summary: string;
  description?: string;
  spec?: string[];
  throws?: string[];
  /** The functions its tree calls, by id, resolved by the types, in the order of their first call. */
  calls: string[];
  /** The functions whose tree calls it. */
  calledBy: string[];
  /** The members of interfaces it calls. */
  members?: string[];
  /** The call nodes of its tree: [node id, function id or member id]. */
  sites: Array<[string, string]>;
  /** How many calls of its tree the types do not resolve (untraceable). */
  untraceable?: number;
  /** The failures that leave it (try/catch considered), with the function that throws each. */
  failures?: Failure[];
  /** The url of its FrameFile. */
  frame: string;
  /** The source file and its inclusive lines, the JSDoc and the overloads included. */
  source?: { file: string; start: number; end: number };
}

/** An endpoint body that is not a function of the catalog: the handler of a Hono pipeline (`tokenApp.post('/', async (c) => { ... })`). */
export interface BodyEntry {
  id: string;
  /** The feature that owns this endpoint implementation. */
  feature?: string;
  /** The endpoint, by id. */
  endpoint: string;
  /** `POST /token`. */
  name: string;
  package: string;
  module: string;
  line: number;
  summary: string;
  calls: string[];
  members?: string[];
  sites: Array<[string, string]>;
  untraceable?: number;
  failures?: Failure[];
  frame: string;
  synthetic?: boolean;
  source?: { file: string; start: number; end: number };
}

/** A failure that leaves a frame. */
export interface Failure {
  /** `TokenError(invalid_client)`, `Error`. */
  error: string;
  /** The function or body whose throw it is. */
  from: string;
}

/** An inclusive source range owned by a feature, using its CLI id. */
export interface FeatureRange {
  feature: string;
  lines: [number, number];
}

/** A source file with Shiki tokens and the colors of its light and dark themes. */
export interface SourceDocument {
  code: string;
  /** The lines features own: a whole file, or the steps of a pipeline. */
  features?: FeatureRange[];
  foreground: string;
  background: string;
  tokens: Array<Array<{ content: string; color: string }>>;
  /** The names of the code and the declarations they go to (symbols.ts); absent in older data. */
  links?: SourceLinks;
  /**
   * The places that use each declaration of the file: `line:column` of the
   * declaration's name → the uses as [file, line, column]. A declaration
   * nothing else uses has none.
   */
  uses?: Record<string, Array<[string, number, number]>>;
}

/**
 * What following the code needs of the map (apps/map src/lib/links.ts): the
 * files, the frames by their lines, the members of the interfaces and their
 * implementations, and the features. The code page reads it as
 * data/code.json, so it does not load map.json; the drawer derives it from
 * map.json.
 */
export interface CodeIndex {
  version: 1;
  sources: MapData['sources'];
  features: MapFeature[];
  /** The functions of the catalog and the endpoint bodies, the functions of the CLI and those the CLI changed in the code it generates, by id. */
  frames: Record<string, CodeFrame>;
  members: Record<string, { type: string; member: string; implementedBy?: string[] }>;
}

/** A function of the catalog or an endpoint body, as the code names and finds it. */
export interface CodeFrame {
  /** `authenticateTokenClient`, or `POST /token` for an endpoint body. */
  name: string;
  kind: 'function' | 'body';
  /** The first paragraph of its JSDoc. */
  summary?: string;
  /** Its file (a key of `sources`) and lines, its JSDoc included. */
  source?: { file: string; start: number; end: number };
}

/** The kind of declaration a name of the code goes to. */
export type LinkKind = 'function' | 'method' | 'property' | 'interface' | 'type' | 'class' | 'enum' | 'enum-member' | 'variable' | 'parameter' | 'type-parameter' | 'module' | 'other';

/** A declaration a name of the code goes to (symbols.ts). */
export interface LinkTarget {
  /** The source file of the declaration, a key of MapData.sources. */
  file: string;
  /** The line (1-based) and the column (0-based, in UTF-16 code units) of the declaration's name; a module is its first line. */
  line: number;
  column: number;
  name: string;
  kind: LinkKind;
  /** The function of the catalog it declares. */
  function?: string;
  /** The member of an interface it declares, a key of MapData.members. */
  member?: string;
}

/** The names of a source file and the declarations they go to. */
export interface SourceLinks {
  targets: LinkTarget[];
  /** Each name as four numbers: its line (1-based), its column (0-based), its length, and the index of its target. */
  refs: number[];
}

/** A registration or a constructed value whose endpoint destination needs its own evidence, rather than an invented call edge. */
export interface WiringEntry {
  id: string;
  /** The source module, also a key of MapData.sources. */
  file: string;
  lines: [number, number];
  kind: 'middleware' | 'context' | 'callback' | 'initialization';
  code: string;
  /** Whether its endpoint destination is known; knowing only the callback's identity is insufficient. */
  status: 'resolved' | 'untraceable';
  target?: string;
  destinations?: string[];
  why?: string;
}

// ---------------------------------------------------------------------------
// The code the CLI generates

/**
 * What `maronn-oidc generate` writes with the features on by default, for Hono
 * and for Next.js, joined to the code of the apps it is made from and to the
 * functions of the CLI that change it (generated.ts, generated-map.ts).
 */
export interface GeneratedMap {
  /** Every function of the generated code, by id (`generated-hono:endpoints/token/pipeline.ts#token`). */
  functions: Record<string, GeneratedEntry>;
  /** Every function of the CLI, by id (`cli:generate.ts#transformPipeline`). */
  cli: Record<string, CliEntry>;
}

/** A function of the CLI. */
export interface CliEntry {
  id: string;
  name: string;
  summary: string;
  source: { file: string; start: number; end: number };
}

/** A function of the generated code. */
export interface GeneratedEntry {
  id: string;
  name: string;
  /** hono or nextjs. */
  framework: string;
  /** Its file, from the directory the provider is generated into. */
  path: string;
  /** Its path under the directory of the provider and its name: the same for Hono and for Next.js. */
  key: string;
  start: number;
  end: number;
  /** The function of the apps it is made from (MapData.functions); absent for a function the CLI writes itself. */
  from?: string;
  /** The functions of the CLI that changed or wrote it, by id; absent when it is the code of the apps as it is. */
  changedBy?: string[];
  /** Its file, a key of MapData.sources, when the CLI changed or wrote it: another is the code of the apps. */
  file?: string;
  /** The places the CLI changed, in the order of the code. */
  changes?: GeneratedChange[];
}

/**
 * A place the CLI changed in a function: the lines it took out of the file of
 * the apps, and the lines the generated file has there, each as its first and
 * its last line. A side without a line is [n, n - 1]: the place before line n.
 */
export interface GeneratedChange {
  from: [number, number];
  to: [number, number];
}

export interface MapData {
  version: 4;
  frameworks: string[];
  commands: MapCommand[];
  features: MapFeature[];
  flows: Record<string, OpFlow>;
  functions: Record<string, FunctionEntry>;
  bodies: Record<string, BodyEntry>;
  members: Record<string, MemberDoc>;
  /** Registrations and initialization outside ordinary call paths, including modules with no catalog function. */
  wiring?: WiringEntry[];
  /** Source files fetched only when the code drawer opens; shared across functions and frameworks. */
  sources: Record<string, { path: string; url: string; features?: FeatureRange[] }>;
  /** The code the CLI generates and what of it the CLI changed. */
  generated: GeneratedMap;
  /** The changes of the pull request, in the map of a pull request (built with MAP_BASE). */
  changes?: MapChanges;
  /**
   * The url of what the request cases do at each root (RootRequests), by
   * the root's frame id; a root no case was run at has none. Absent when the
   * build ran no case on the live OP.
   */
  requests?: Record<string, string>;
  /** The live OP the cases were run on at the build (packages/live-op): the hash of its probe table, which the page compares with the OP it runs on. Absent when the build ran no case. */
  liveOp?: { probes: string };
  /** The url of the changes that reached main (HistoryData, `./data/history/<hash>.json`); absent when the build read no git history. */
  history?: string;
}

// ---------------------------------------------------------------------------
// History

/** The changes that reached main, newest first, read from its first-parent history (packages/map-analysis/src/history.ts). */
export interface HistoryData {
  version: 1;
  /** owner/name on GitHub, when known: the numbers and commits link there. */
  repository?: string;
  /** The history was read from a shallow clone: older changes are missing. */
  shallow?: boolean;
  /**
   * The build was given the pull requests on GitHub (MAP_PULLS): a change
   * whose number GitHub confirms (HistoryEntry.onGitHub) has that pull
   * request's title and body, and links to it. Another number may name a pull
   * request of another repository whose history was brought in.
   */
  pulls?: true;
  entries: HistoryEntry[];
  /** A function id (present or past) → the indices in `entries` of the changes that touched it, newest first. */
  functions: Record<string, number[]>;
}

/** A commit of the first-parent history of main and what it brought: a pull request merged or squashed, or a commit pushed without one. */
export interface HistoryEntry {
  /** The commit on main (full sha). */
  commit: string;
  /** When it reached main: the committer date of that commit, ISO 8601. */
  date: string;
  /** A merge of a pull request, a squash of one (`title (#12)`), or a commit pushed without one. */
  kind: 'merge' | 'squash' | 'direct';
  pr?: number;
  title: string;
  /** The branch a merged pull request came from. */
  branch?: string;
  /** The body of the pull request on GitHub, when the build was given it (MAP_PULLS). */
  body?: string;
  /** The git author names of its commits, each once (who did it: a person or an agent). */
  authors: string[];
  /** Its commits, oldest first: for a merge the commits of the branch (merge commits left out), else the commit itself. */
  commits: HistoryCommit[];
  /** The files it changed against the first parent. */
  files: HistoryFile[];
  /** The functions of the catalog's roots it added, modified or removed, by the catalog's own reading of the text. */
  functions: HistoryFunction[];
  /** The change notes (apps/map/changes/*.md) it added or modified. */
  notes: string[];
  additions: number;
  deletions: number;
  /**
   * The pull requests it brought to main that are no change of their own: one
   * merged into a branch that this change merged (a pull of main pushed as a
   * merge, a pull request into another's branch), newest first.
   */
  carried?: Array<{ pr: number; title: string; commit: string; body?: string; onGitHub?: true }>;
  /** GitHub has the pull request of this number with this commit as its merge (or squash): its title and body are that pull request's. */
  onGitHub?: true;
  /** The oldest commit a shallow clone has: git sees its whole tree as added, so what it changed is not known and it lists no files nor functions. */
  boundary?: true;
  /** The url of its diff of the provider's code (HistoryDetail), read when its page opens; absent when it changed none of that code and wrote no note. */
  detail?: string;
}

/**
 * What a change did to the provider's code, as a diff kept apart from the
 * rest (history.ts): the files of the catalog's roots it changed, each with
 * its hunks and the functions they belong to, and the text of the change
 * notes it wrote. The page of the change shows it function by function, and
 * an AI reads it beside the code as it is now (history-brief.ts): only the
 * code the OSS ships, not its tests, documents or tools.
 */
export interface HistoryDetail {
  version: 1;
  commit: string;
  notes: Array<{ path: string; text: string }>;
  files: HistoryFileDiff[];
}

/** A file of the provider's code a change changed (HistoryDetail.files), with its diff. */
export interface HistoryFileDiff {
  path: string;
  /** The path before a rename. */
  from?: string;
  status: HistoryFile['status'];
  /**
   * The functions of HistoryEntry.functions in this file, each with the hunks
   * of its own lines: git's hunks (three lines of context) cut where the lines
   * of another function or of the file around them change.
   */
  functions: Array<{ id: string; hunks: DiffHunk[] }>;
  /** The hunks of the changes outside the functions (imports, types, constants). */
  outside: DiffHunk[];
  /** Why the hunks are left out: the file's diff is too long to keep ('file', a package added at once), or the change kept as much as it may before this file ('change'). The counts of HistoryEntry.files stay. */
  omitted?: 'file' | 'change';
}

/** A commit of a change (HistoryEntry.commits). */
export interface HistoryCommit {
  sha: string;
  subject: string;
  /** The committer date, ISO 8601. */
  date: string;
  author: string;
}

/** A file a change changed against the first parent (HistoryEntry.files); `from` is the path before a rename. */
export interface HistoryFile {
  path: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed';
  from?: string;
  /** The lines added and removed; 0 for a binary file. */
  additions: number;
  deletions: number;
}

/** A function a change added, modified or removed (HistoryEntry.functions), by its id in the catalog (the id it had, for a removed one). */
export interface HistoryFunction {
  id: string;
  name: string;
  status: 'added' | 'modified' | 'removed';
}

// ---------------------------------------------------------------------------
// Changes

/**
 * How the pull request changed a frame: added, modified (its code), moved
 * (to another file, its code the same), docs (its JSDoc only), removed, or
 * noted (its code is the same, a change note explains it).
 */
export type ChangeKind = 'added' | 'modified' | 'moved' | 'docs' | 'removed' | 'noted';

/** A part of a unified diff: its lines (` `, `-` or `+`, then the text) from a line of the base and of the head. */
export interface DiffHunk {
  base: number;
  head: number;
  lines: string[];
  /** The tokens of each line, without its marker, from its revision. */
  tokens?: SourceDocument['tokens'];
}

/** A change inside an expression of a node: `<` changed to `<=`, an argument added. */
export interface ExprChange {
  /** In words: `\`<\` を \`<=\` に変えた`. */
  text: string;
  before?: string;
  after?: string;
}

/** A node of the tree before the change that the tree after has no match for. */
export interface RemovedNode {
  /** The node of the tree after it stood behind (absent: first of its list). */
  after?: string;
  /** The node of the tree after whose list it was in ('' for the body). */
  parent: string;
  /** The branch of the parent, for a decision. */
  branch?: string;
  node: TreeNode;
}

export interface FrameChange {
  kind: ChangeKind;
  /** The tree before the change (for a modified, moved or removed frame). */
  before?: FlowTree;
  /** The nodes of the tree after: added, or modified (matched, with other code). '' is the start (the declaration). */
  marks: Record<string, 'added' | 'modified'>;
  removed: RemovedNode[];
  /** The changes inside the expressions of the modified nodes. */
  exprs: Record<string, ExprChange[]>;
  /**
   * The hunks by node: each run of changed lines, with the lines around it
   * that its node holds, on the smallest node whose lines hold the run (a
   * marked one first); '' holds the runs in the JSDoc and the declaration.
   */
  hunks: Record<string, DiffHunk[]>;
  /** The diff in words, one phrase a change. */
  summary: string[];
}

/** What a change note says about a frame: the text of the section that names it. */
export interface ChangeNoteText {
  file: string;
  /** The heading of the section. */
  heading: string;
  /** Its text, the HTML comments and the `テストを変えない理由:` line left out. */
  text: string;
  /** What its `テストを変えない理由:` line says: why the pull request changes none of the frame's tests. */
  reason?: string;
  /** It has a `テストを変えない理由:` line, an empty one (the place the draft left) included. */
  reasonLine?: boolean;
}

/** A change note of the pull request: what its text before the first heading says the pull request does. */
export interface ChangeNote {
  file: string;
  title?: string;
  summary: string;
}

/** A way from an endpoint to a change. */
export interface Reach {
  /** The source the endpoint is generated from: hono (Hono, Express and Fastify) or nextjs. */
  source: string;
  /** The frameworks that have the endpoint from that source. */
  frameworks: string[];
  endpoint: string;
  /** The step the way goes through. */
  step?: string;
  /** The frames to open from the root of the endpoint, by key. */
  frames: string[];
  decisions: Decisions;
  /** The frames between the root and the change, by id. */
  via: string[];
  /** The features the way needs on, by id (`refresh-token`). */
  features: string[];
  /** The changed node (or the call into the changed frame), as a decision key. */
  target: string;
  /** The change the way leads to, in words (`条件 \`a < b\``), when the frame has changes at more than one place. */
  label?: string;
  /**
   * The members of interfaces the way goes through below its last frame,
   * outermost first: the trace stops at the call of the first (an
   * implementation has no frame to open), the implementations of each call
   * the next, and the last calls the change or is the member whose
   * implementation changed.
   */
  through?: string[];
  /**
   * For a change that makes a new failure leave its frame: the frame on the
   * way whose `try` catches it (its id, name and `try` node, and the first
   * call of its catch, `respondTokenError(…)`).
   */
  caught?: { frame: string; name: string; node: string; call?: string };
  /** For a change that makes a new failure leave its frame: nothing on the way catches it, so it leaves the endpoint. */
  escapes?: true;
}

/** A frame the pull request changed, or one its change notes explain. */
export interface FrameChangeEntry {
  /** The frame's id; for a removed one, the id it had in the base. */
  id: string;
  name: string;
  package: string;
  module: string;
  line: number;
  kind: ChangeKind;
  /** An endpoint body, not a function of the catalog. */
  body?: boolean;
  /** The module it was in, when it moved. */
  from?: string;
  /** The diff in words. */
  summary: string[];
  /** The changes by what they are: `condition`, `call`, `return`, `throw`, `action`, ... each `+n` added, `-n` removed, `~n` modified. */
  counts: Record<string, number>;
  /** The lines of the head it adds or rewrites. */
  changedLines?: number[];
  notes?: ChangeNoteText[];
  /** Where the change takes effect: the ways from the endpoints. */
  reach: Reach[];
  /** The members of interfaces whose implementation it changed (every call of them is reached). */
  members?: string[];
  /**
   * The counts (see counts) of the changes inside the implementation of each
   * member of `members`: what a call of that member leads to, where `counts`
   * holds every change of the frame.
   */
  memberCounts?: Record<string, Record<string, number>>;
  /** The failures that leave it now and did not before, and the other way. */
  failuresAdded?: string[];
  failuresRemoved?: string[];
  /** Calls in it whose target the types do not tell. */
  untraceable?: number;
  /**
   * Calls whose target the types do not tell, outside the frames the change
   * is known to reach, that call a method of the name of a member the change
   * reaches through (`c.get('consentResolver')?.recordGrant(…)` for a change
   * of the implementation of `recordGrant`): the change may reach the
   * endpoints through them too, which the reach does not hold.
   */
  untraceableCallers?: Array<{ frame: string; node: string; why: string }>;
  /** The first line of what the notes say; absent without a note. */
  noteLine?: string;
  /** A note with text names it. */
  documented: boolean;
  /** The first `テストを変えない理由:` line of the sections that name it, and the note it is in. */
  testReason?: { text: string; note: string };
  /**
   * A change the map requires a note for: its code changed (not only its
   * comments or its layout, which leave the tree the same) and it reaches an
   * endpoint, or it is an endpoint body.
   */
  required: boolean;
}

/** The changes of the pull request the map is built for: those of the working tree since it forked from the base. */
export interface MapChanges {
  base: { ref: string; commit: string };
  head: { commit: string; dirty: boolean };
  pullRequest?: { number: number; title?: string; url?: string };
  notes: ChangeNote[];
  frames: FrameChangeEntry[];
  /** The sections of the notes whose heading names no frame: text about the whole pull request (背景, for one). */
  unmatched: Array<{ file: string; heading: string; text: string }>;
  /** The headings that name a function the catalog does not have. */
  unknown: Array<{ file: string; reference: string }>;
  /** The headings that name more than one changed frame by a bare name: narrow them with the root (`core:verifyClientSecret`). */
  ambiguous: Array<{ file: string; reference: string; matches: string[] }>;
  /** The changed frames that require a note and have none (the check of the map fails on them). */
  undocumented: string[];
  /** Changed lines of the files of the catalog outside every frame (imports, types, constants). */
  outside: Array<{ file: string; lines: number[] }>;
  /** The changed files that hold no frame and no test: documents, the CLI, the map itself (the tests have their own diff). */
  otherFiles: number;
  /** The changed test files (tests, specs and feature files), which the diff of the tests reads. */
  testFiles?: number;
  /** The lines the pull request adds to the code outside the tests and the generated samples, by what they hold: only comments, or code (lines.ts). */
  addedLines?: { comment: number; code: number };
  /**
   * The changed frames that require a note (`required`) whose related tests
   * the pull request neither added nor changed, without a reason not to in
   * their note (`テストを変えない理由:`): the check of the map fails on them.
   * Set by the diff of the tests (packages/test-catalog).
   */
  untested?: string[];
}
