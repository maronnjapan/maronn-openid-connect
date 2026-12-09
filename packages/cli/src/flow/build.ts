/**
 * The OpFlow of a generation, built from the descriptions the app gives of
 * its endpoints and steps (the catalog of extract/meta.ts: the `meta` of every
 * step, the `endpoint` of every endpoint.ts, the `contribution` of a feature).
 *
 * `maronn-oidc graph` draws it and `--flow` checks a document against it, so
 * a box of the diagram is always one function of the generated code: both
 * come from the same files.
 */
import type { DbKind } from '../db.js';
import { findFunctions, idOf, type FunctionCard, type FunctionCatalog } from '../extract/functions.js';
import type { EdgeMeta, EndpointMeta, SourceCatalog, StepMeta } from '../extract/meta.js';
import { readExtractionDefinition, readFunctionCatalog, readSourceCatalog, readSourceFiles } from '../extract/templates.js';
import { enabledFeatureIds, featureKeyOf, type OidcFeatureConfig } from '../registry.js';
import type { FlowEdge, FlowEndpoint, FlowStep, FlowStepKind, OpFlow } from './types.js';

export interface BuildOpFlowOptions {
  features: OidcFeatureConfig;
  /** Custom scopes declared with --scope (default: none). */
  scopes?: string[];
  /** --db kind (default: none, the in-memory stores). */
  db?: DbKind;
  /**
   * The framework whose source the steps and their functions are read from
   * (default: hono). The endpoints and steps are the same for every
   * framework; the functions of the steps are the ones of its own source
   * (apps/nextjs for nextjs, apps/hono for the others).
   */
  framework?: string;
  /** The catalog to build from (default: the one of the framework's source). */
  catalog?: SourceCatalog;
  /**
   * The function catalog the calls of the steps are read from (default: the
   * one of the repository, or the baked one of the published package). An
   * empty catalog leaves every step without calls.
   */
  functions?: FunctionCatalog;
}

/** Where the steps of a framework are extracted from: the source name and its root (extract.json). */
export interface ProviderSource {
  /** The name of the source, the root of the function ids of the steps (hono, nextjs). */
  source: string;
  /** The directory under the source the steps are relative to (oidc-provider, app). */
  root: string;
  /** Every app source of extract.json (hono, nextjs): the roots that are not libraries. */
  sources: string[];
}

/** The step kinds, in the order the legend of a diagram lists them. */
export const FLOW_STEP_KINDS: readonly FlowStepKind[] = [
  'parse',
  'resolve',
  'validate',
  'decide',
  'dispatch',
  'issue',
  'persist',
  'transform',
  'respond',
];

/** The framework whose source describes the provider when none is named. */
const DEFAULT_FRAMEWORK = 'hono';

const catalogs = new Map<string, SourceCatalog>();

/** The source of a framework in extract.json (default: hono). */
export function providerSource(framework = DEFAULT_FRAMEWORK): ProviderSource {
  const definition = readExtractionDefinition();
  const entry = definition.frameworks[framework];
  if (!entry) throw new Error(`extract.json has no ${framework} framework`);
  return { source: entry.source, root: entry.root, sources: Object.keys(definition.sources) };
}

/**
 * The catalog of the source of a framework (default: hono). The steps and
 * endpoints of every source are the same (the shared files and the
 * endpoint.ts files are kept equal by lint-provider-layers); the catalogs
 * differ in where the files are.
 */
export function providerCatalog(framework = DEFAULT_FRAMEWORK): SourceCatalog {
  const { source, root } = providerSource(framework);
  const key = `${source}:${root}`;
  let catalog = catalogs.get(key);
  if (catalog === undefined) {
    const definition = readExtractionDefinition();
    const files = readSourceFiles(source, definition);
    catalog = readSourceCatalog(source, root, files, definition);
    catalogs.set(key, catalog);
  }
  return catalog;
}

/** The id of the card of a step's function in the function catalog. */
export function stepFunctionId(step: { file: string; function: string }, where: ProviderSource): string {
  return idOf(where.source, `${where.root}/${step.file}`, step.function);
}

/**
 * Build the OpFlow of a generation: the endpoints the features produce, in
 * the order of their descriptions, with their steps and arrows.
 */
export function buildOpFlow(options: BuildOpFlowOptions): OpFlow {
  const catalog = options.catalog ?? providerCatalog(options.framework);
  const functions = options.functions ?? readFunctionCatalog();
  const where = providerSource(options.framework);
  const enabled = new Set(enabledFeatureIds(options.features));
  const isOn = (feature: string | undefined) => feature === undefined || enabled.has(feature);
  const endpoints = catalog.endpoints
    .filter((endpoint) => isOn(endpoint.feature))
    .sort((a, b) => a.order - b.order)
    .map((endpoint) => buildEndpoint(endpoint, catalog, isOn, functions, where));
  const ids = new Set(endpoints.map((endpoint) => endpoint.id));
  const journeys = catalog.endpoints
    .filter((endpoint) => isOn(endpoint.feature))
    .flatMap((endpoint) => endpoint.journeys ?? [])
    .filter((journey) => ids.has(journey.from) && ids.has(journey.to))
    .sort((a, b) => a.order - b.order)
    .map(({ order: _order, ...edge }) => toEdge(edge));
  return {
    version: 2,
    features: { ...options.features },
    scopes: [...(options.scopes ?? [])],
    db: options.db ?? null,
    endpoints,
    edges: journeys,
  };
}

function buildEndpoint(
  meta: EndpointMeta & { file: string },
  catalog: SourceCatalog,
  isOn: (feature: string | undefined) => boolean,
  functions: FunctionCatalog,
  where: ProviderSource,
): FlowEndpoint {
  const listed: (StepMeta & { file: string })[] = meta.steps
    .map((id) => catalog.steps.find((step) => step.endpoint === meta.id && step.id === id))
    .filter((step): step is StepMeta & { file: string } => step !== undefined && isOn(step.feature))
    .map((step) => withContributions(step, catalog, isOn))
    // A step of an endpoint a feature serves belongs to that feature already.
    .map((step) => (step.feature !== undefined && step.feature === meta.feature ? { ...step, feature: undefined } : step));
  // An optional input is listed only when a step of this generation defines it.
  const defined = new Set([...(meta.initial ?? []), ...listed.flatMap((step) => step.produces)]);
  const steps = listed.map((step) =>
    step.optional === undefined
      ? step
      : { ...step, consumes: step.consumes.filter((name) => !step.optional!.includes(name) || defined.has(name)) },
  );
  return {
    id: meta.id,
    label: meta.label,
    ...(meta.summary === undefined ? {} : { summary: meta.summary }),
    path: meta.path,
    methods: [...meta.methods],
    layer: meta.layer,
    group: { ...meta.group },
    ...(meta.spec === undefined ? {} : { spec: meta.spec }),
    ...(meta.feature === undefined ? {} : { feature: featureKeyOf(meta.feature) }),
    rearrangeable: meta.rearrangeable,
    ...(meta.initial === undefined ? {} : { initial: [...meta.initial] }),
    steps: steps.map((step) => toFlowStep(step, functions, where)),
    edges: endpointEdges(meta, steps),
  };
}

/** A step with what the enabled features contribute to it (contribute() of a feature). */
function withContributions<S extends StepMeta>(step: S, catalog: SourceCatalog, isOn: (feature: string | undefined) => boolean): S {
  const contributions = catalog.contributions.filter(
    (contribution) =>
      contribution.endpoint === step.endpoint && contribution.step === step.id && isOn(contribution.feature),
  );
  if (contributions.length === 0) return step;
  const calls = [...(step.calls ?? []), ...contributions.flatMap((contribution) => contribution.calls ?? [])];
  const consumes = [...step.consumes];
  for (const name of contributions.flatMap((contribution) => contribution.consumes ?? [])) {
    if (!consumes.includes(name)) consumes.unshift(name);
  }
  const specs = contributions.flatMap((contribution) => (contribution.spec === undefined ? [] : [contribution.spec]));
  const spec = specs.length === 0 ? step.spec : [step.spec, ...specs].filter((part) => part !== undefined).join(' / ');
  return { ...step, calls, consumes, ...(spec === undefined ? {} : { spec }) };
}

/**
 * The box of a step. Its calls are the ones the source of its function shows
 * (the card of the function catalog), then the functions the features
 * contribute; a name the catalog does not resolve, or a method of a resolver
 * (`consentResolver.recordGrant`), is a dynamic call.
 */
function toFlowStep(step: StepMeta & { file: string }, functions: FunctionCatalog, where: ProviderSource): FlowStep {
  const functionId = stepFunctionId(step, where);
  const card = functions.functions[functionId];
  const calls = [...(card?.calls ?? [])];
  const dynamicCalls: string[] = [];
  for (const name of step.calls ?? []) {
    const target = name.includes('.') ? undefined : resolveContributedName(name, functions, where);
    if (target !== undefined) {
      if (!calls.includes(target.id)) calls.push(target.id);
    } else if (!dynamicCalls.includes(name)) {
      dynamicCalls.push(name);
    }
  }
  return {
    ...(card === undefined ? {} : { functionId }),
    calls,
    ...(dynamicCalls.length === 0 ? {} : { dynamicCalls }),
    consumes: [...step.consumes],
    produces: [...step.produces],
    removable: step.removable,
    id: step.id,
    label: step.label,
    kind: step.kind,
    ...(step.spec === undefined ? {} : { spec: step.spec }),
    function: step.function,
    ...(step.feature === undefined ? {} : { feature: featureKeyOf(step.feature) }),
    ...(step.fallback === undefined ? {} : { fallback: step.fallback }),
    ...(step.after === undefined ? {} : { after: [...step.after] }),
    ...(step.before === undefined ? {} : { before: [...step.before] }),
    ...(step.calledFrom === undefined ? {} : { calledFrom: [...step.calledFrom] }),
  };
}

/**
 * The card a bare name of a step meta or a contribution refers to: a function
 * of the provider's own source first (a feature's module), else one of a
 * library; a name of another app source, or an ambiguous one, is not resolved.
 */
function resolveContributedName(name: string, functions: FunctionCatalog, where: ProviderSource): FunctionCard | undefined {
  const candidates = findFunctions(functions, name).filter((card) => card.exported);
  const own = candidates.filter((card) => card.package === where.source);
  if (own.length === 1) return own[0];
  const libraries = candidates.filter((card) => !where.sources.includes(card.package));
  return libraries.length === 1 ? libraries[0] : undefined;
}

function toEdge(edge: EdgeMeta): FlowEdge {
  return edge.label === undefined
    ? { from: edge.from, to: edge.to, kind: edge.kind }
    : { from: edge.from, to: edge.to, label: edge.label, kind: edge.kind };
}

/**
 * The arrows between the given steps of an endpoint of the provider, as a
 * generation that has just those steps draws them (the steps of features that
 * are off left out). A viewer that hides the steps of a feature asks for the
 * arrows this way instead of cutting them out of a diagram with every feature.
 */
export function edgesForSteps(endpointId: string, stepIds: readonly string[], catalog: SourceCatalog = providerCatalog()): FlowEdge[] {
  const meta = catalog.endpoints.find((endpoint) => endpoint.id === endpointId);
  if (meta === undefined) throw new Error(`Unknown endpoint "${endpointId}"`);
  const wanted = new Set(stepIds);
  const steps = meta.steps
    .map((id) => catalog.steps.find((step) => step.endpoint === meta.id && step.id === id))
    .filter((step): step is StepMeta & { file: string } => step !== undefined && wanted.has(step.id));
  return endpointEdges(meta, steps);
}

/** The arrows of an endpoint, from its edge description (see EndpointEdges of the app). */
function endpointEdges(meta: EndpointMeta, steps: readonly StepMeta[]): FlowEdge[] {
  const present = new Set(steps.map((step) => step.id));
  const branchSteps = new Set(
    (meta.edges.forks ?? []).flatMap((fork) => fork.branches.map((branch) => branch.step)),
  );
  const off = new Set([...(meta.edges.off ?? []), ...branchSteps]);
  const edges: FlowEdge[] = [];
  if (meta.edges.chain) {
    const stages = steps.map((step) => step.id).filter((id) => id !== meta.errorStep && !off.has(id));
    for (let index = 0; index + 1 < stages.length; index += 1) {
      const from = stages[index] as string;
      const to = stages[index + 1] as string;
      const branches = (meta.edges.forks ?? [])
        .filter((fork) => fork.at === from)
        .flatMap((fork) => fork.branches)
        .filter((branch) => present.has(branch.step));
      if (branches.length === 0) {
        edges.push({ from, to, kind: 'flow' });
        continue;
      }
      for (const branch of branches) {
        edges.push({ from, to: branch.step, label: branch.label, kind: 'branch' });
        edges.push({ from: branch.step, to, kind: 'flow' });
      }
    }
  }
  for (const rule of meta.edges.fromKind ?? []) {
    if (!present.has(rule.to)) continue;
    for (const step of steps) {
      if (step.kind === rule.kind) edges.push({ from: step.id, to: rule.to, label: rule.label, kind: 'branch' });
    }
  }
  for (const edge of meta.edges.extra ?? []) {
    if (present.has(edge.from) && present.has(edge.to)) edges.push(toEdge(edge));
  }
  if (meta.errorStep !== undefined && present.has(meta.errorStep)) {
    for (const step of steps) {
      if (step.kind !== 'respond' && step.id !== meta.errorStep) {
        edges.push({ from: step.id, to: meta.errorStep, kind: 'error' });
      }
    }
  }
  return edges;
}
