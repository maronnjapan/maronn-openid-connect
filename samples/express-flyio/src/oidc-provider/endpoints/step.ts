export type StepKind =
  | 'parse'
  | 'resolve'
  | 'validate'
  | 'decide'
  | 'dispatch'
  | 'issue'
  | 'persist'
  | 'transform'
  | 'respond';

export interface StepMeta {
  readonly id: string;
  readonly endpoint: string;
  readonly feature?: string;
  readonly kind: StepKind;
  readonly label: string;
  readonly spec?: string;
  readonly function: string;
  readonly calls?: readonly string[];
  readonly consumes: readonly string[];
  readonly optional?: readonly string[];
  readonly produces: readonly string[];
  readonly removable: boolean;
  readonly fallback?: boolean;
  readonly after?: readonly string[];
  readonly before?: readonly string[];
  readonly calledFrom?: readonly string[];
}

export function step<const M extends StepMeta>(meta: M): M {
  return meta;
}

export interface StepContribution {
  readonly endpoint: string;
  readonly step: string;
  readonly feature: string;
  readonly calls?: readonly string[];
  readonly consumes?: readonly string[];
  readonly spec?: string;
}

export function contribute<const C extends StepContribution>(contribution: C): C {
  return contribution;
}

export interface EdgeMeta {
  readonly from: string;
  readonly to: string;
  readonly label?: string;
  readonly kind: 'flow' | 'branch' | 'error';
}

export interface JourneyMeta extends EdgeMeta {
  readonly order: number;
}

export interface EndpointEdges {
  readonly chain: boolean;
  readonly off?: readonly string[];
  readonly forks?: readonly { readonly at: string; readonly branches: readonly { readonly step: string; readonly label: string }[] }[];
  readonly fromKind?: readonly { readonly kind: StepKind; readonly to: string; readonly label: string }[];
  readonly extra?: readonly EdgeMeta[];
}

export interface EndpointMeta {
  readonly id: string;
  readonly order: number;
  readonly label: string;
  readonly path: string;
  readonly methods: readonly string[];
  readonly layer: 'api' | 'browser' | 'metadata';
  readonly group: { readonly id: string; readonly label: string };
  readonly spec?: string;
  readonly feature?: string;
  readonly rearrangeable: boolean;
  readonly initial?: readonly string[];
  readonly steps: readonly string[];
  readonly errorStep?: string;
  readonly edges: EndpointEdges;
  readonly journeys?: readonly JourneyMeta[];
}

export function defineEndpoint<const M extends EndpointMeta>(meta: M): M {
  return meta;
}
