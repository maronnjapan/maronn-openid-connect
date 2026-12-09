/**
 * Where each endpoint and step of the flow lives in the generated output of a
 * framework, so a diagram or a UI can point at the file to open.
 *
 * Hono, Express and Fastify are extracted from apps/hono, Next.js from
 * apps/nextjs. In both, a step is its own file under steps/, and an endpoint
 * is the file that holds its blocks beside its endpoint.ts: its pipeline.ts,
 * its Route Handler (Next.js), or the page that runs its steps, for a screen.
 */
import { posix } from 'node:path';
import type { SourceCatalog } from '../extract/meta.js';
import { readExtractionDefinition } from '../extract/templates.js';
import { providerCatalog } from './build.js';
import type { OpFlow } from './types.js';

/** The files an endpoint directory can hold its blocks or handlers in, the first one there is. */
const ENDPOINT_MODULES = ['pipeline.ts', 'route.ts', 'page.tsx', 'page.ts'];

/**
 * Return a copy of the flow whose endpoints and steps name the generated
 * module of the framework (catalog: the one of the framework's source). An
 * unknown framework leaves the flow untouched.
 */
export function annotateFlowModules(flow: OpFlow, framework: string, catalog?: SourceCatalog): OpFlow {
  if (catalog === undefined && readExtractionDefinition().frameworks[framework] === undefined) return flow;
  const source = catalog ?? providerCatalog(framework);
  return {
    ...flow,
    endpoints: flow.endpoints.map((endpoint) => {
      const definition = source.endpoints.find((candidate) => candidate.id === endpoint.id);
      if (definition === undefined) return endpoint;
      const directory = posix.dirname(definition.file);
      return {
        ...endpoint,
        module: endpointModule(directory, source),
        steps: endpoint.steps.map((step) => {
          const file = source.steps.find((candidate) => candidate.endpoint === endpoint.id && candidate.id === step.id)?.file;
          return file === undefined ? step : { ...step, module: file };
        }),
      };
    }),
  };
}

/** The file of an endpoint directory that holds its blocks or handlers; its endpoint.ts when it has none. */
function endpointModule(directory: string, catalog: SourceCatalog): string {
  const files = new Set(catalog.files);
  for (const name of ENDPOINT_MODULES) {
    const path = `${directory}/${name}`;
    if (files.has(path)) return path;
  }
  return `${directory}/endpoint.ts`;
}
