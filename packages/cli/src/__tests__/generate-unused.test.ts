import { describe, it, expect } from 'vitest';
import {
  dropArguments,
  dropUnusedBindings,
  dropUnusedImports,
  dropUnusedParameters,
  droppedParameters,
  transformPipeline,
} from '../generate.js';
import type { SourceCatalog } from '../extract/meta.js';

// The generator drops what a removed owner block was the only reader of. A name read only inside `${…}`
// is still read: dropping it would leave the output without the import or the value it needs.
describe('dropUnusedImports', () => {
  it('should keep an import that only a template expression reads', () => {
    const source = [
      "import { describeKey } from './key.js';",
      "import { removed } from './removed.js';",
      '',
      'export function label(key: string): string {',
      '  return `key ${describeKey(key)}`;',
      '}',
      '',
    ].join('\n');

    expect(dropUnusedImports(source)).toBe(source.replace("import { removed } from './removed.js';\n", ''));
  });
});

describe('dropUnusedBindings', () => {
  it('should keep a binding that a later block reads only inside a template expression and drop one only its text names', () => {
    const source = [
      'export async function POST(request: Request) {',
      '  // [read-host] Read the host',
      '  const host = new URL(request.url).host;',
      '  const port = new URL(request.url).port;',
      '  // [respond] Respond',
      '  return Response.json({ issuer: `https://${host}/port` });',
      '}',
      '',
    ].join('\n');

    expect(dropUnusedBindings(source)).toBe(source.replace('  const port = new URL', '  new URL'));
  });

  // Without its declaration line, the rest of a template literal that the line opens has no opening backtick.
  it('should keep a binding whose declaration line opens a multi-line template literal that a later block reads', () => {
    const source = [
      'export async function POST(request: Request) {',
      '  // [describe-request] Describe the request',
      '  const message = `first ${request.url}',
      'second`;',
      '  // [respond] Respond',
      '  return new Response(message);',
      '}',
      '',
    ].join('\n');

    expect(dropUnusedBindings(source)).toBe(source);
  });

  it('should keep a binding that a later block reads after a backtick in a regex literal', () => {
    const source = [
      'export async function POST(request: Request) {',
      '  // [read-body] Read the body',
      '  const raw = await request.text();',
      '  // [check-url] Check the URL',
      '  if (/`/.test(request.url)) throw new Error();',
      '  // [respond] Respond',
      '  return new Response(raw);',
      '}',
      '',
    ].join('\n');

    expect(dropUnusedBindings(source)).toBe(source);
  });
});

describe('transformPipeline', () => {
  it('should leave undefined the value of a removed block that a later block reads only inside a template expression', () => {
    const route = [
      'export async function POST(request: Request) {',
      '  // [read-host] (feature: demo) Read the host',
      '  const host = new URL(request.url).host;',
      '',
      '  // [respond] Respond',
      '  return Response.json({ issuer: `https://${host}`, method: request.method });',
      '}',
      '',
    ].join('\n');
    const catalog: SourceCatalog = {
      files: [],
      steps: [
        {
          id: 'read-host',
          endpoint: 'demo',
          feature: 'demo',
          kind: 'parse',
          label: 'Read the host',
          function: 'readHost',
          consumes: [],
          produces: ['host'],
          removable: true,
          file: '_oidc-provider/features/demo/steps/read-host.ts',
        },
      ],
      endpoints: [
        {
          id: 'demo',
          order: 1,
          label: 'Demo',
          path: '/demo',
          methods: ['POST'],
          layer: 'api',
          group: { id: 'demo', label: 'Demo' },
          rearrangeable: false,
          steps: ['read-host', 'respond'],
          edges: { chain: true },
          file: 'demo/endpoint.ts',
        },
      ],
      contributions: [],
    };

    expect(transformPipeline(route, 'demo/route.ts', new Set(), catalog)).toBe(
      [
        'export async function POST(request: Request) {',
        '  const host = undefined;',
        '',
        '  // [respond] Respond',
        '  return Response.json({ issuer: `https://${host}`, method: request.method });',
        '}',
        '',
      ].join('\n'),
    );
  });
});

// A parameter of the block function that only a removed owner block read goes, with what the handler passed for it.
describe('dropUnusedParameters', () => {
  const pipeline = [
    "import { toResponse, type EndpointHandler, type EndpointResponse, type ResponseHeaders } from '../handler.js';",
    "import { tokenRequestOf } from './request.js';",
    '',
    'async function answerToken({ request, deps }: EndpointInput): Promise<Response> {',
    '  const responseHeaders: ResponseHeaders = {};',
    '  return toResponse(await token(deps, request, responseHeaders), responseHeaders);',
    '});',
    '',
    'async function token(',
    '  deps: ProviderDependencies,',
    '  request: Request,',
    '  responseHeaders: ResponseHeaders,',
    '): Promise<EndpointResponse> {',
    '  // [parse-request] Parse the request',
    '  const params = parse(await tokenRequestOf(request));',
    '  // [respond] Respond',
    '  return respond(deps, params);',
    '}',
    '',
  ].join('\n');

  it('should drop a parameter nothing reads, the argument passed for it and the value the handler only handed on', () => {
    expect(dropUnusedParameters(pipeline)).toBe(
      [
        "import { toResponse, type EndpointHandler, type EndpointResponse, type ResponseHeaders } from '../handler.js';",
        "import { tokenRequestOf } from './request.js';",
        '',
        'async function answerToken({ request, deps }: EndpointInput): Promise<Response> {',
        '  return toResponse(await token(deps, request));',
        '});',
        '',
        'async function token(',
        '  deps: ProviderDependencies,',
        '  request: Request,',
        '): Promise<EndpointResponse> {',
        '  // [parse-request] Parse the request',
        '  const params = parse(await tokenRequestOf(request));',
        '  // [respond] Respond',
        '  return respond(deps, params);',
        '}',
        '',
      ].join('\n'),
    );
  });

  it('should leave a module whose block function reads every parameter as it is', () => {
    const source = pipeline.replace('  return respond(deps, params);', '  return respond(deps, params, responseHeaders);');

    expect(dropUnusedParameters(source)).toBe(source);
  });

  it('should keep the value of the handler when something else still reads it', () => {
    const source = pipeline.replace(
      '  return toResponse(await token(deps, request, responseHeaders), responseHeaders);',
      "  responseHeaders['X-Trace'] = '1';\n  return toResponse(await token(deps, request, responseHeaders), responseHeaders);",
    );

    expect(dropUnusedParameters(source)).toContain(
      [
        '  const responseHeaders: ResponseHeaders = {};',
        "  responseHeaders['X-Trace'] = '1';",
        '  return toResponse(await token(deps, request), responseHeaders);',
      ].join('\n'),
    );
  });

  it('should drop a parameter written on the line of the function and the argument of a call on one line', () => {
    const source = [
      "const answerRegistration = async ({ request, deps, edge }) => toResponse(await register(deps, request, edge));",
      '',
      'async function register(deps: ProviderDependencies, request: Request, edge: ProviderEdge): Promise<EndpointResponse> {',
      '  // [parse-request] Parse the request',
      '  return parse(deps, request);',
      '}',
      '',
    ].join('\n');

    expect(dropUnusedParameters(source)).toBe(
      [
        "const answerRegistration = async ({ request, deps, edge }) => toResponse(await register(deps, request));",
        '',
        'async function register(deps: ProviderDependencies, request: Request): Promise<EndpointResponse> {',
        '  // [parse-request] Parse the request',
        '  return parse(deps, request);',
        '}',
        '',
      ].join('\n'),
    );
  });

  // A Route Handler hands the value on to toResponse(); GET and POST each declare one of their own.
  it('should drop the value each Route Handler only handed on to toResponse()', () => {
    const route = [
      'export async function GET(request: Request): Promise<Response> {',
      '  const responseHeaders: ResponseHeaders = {};',
      '  const response = await userinfo(deps, request, responseHeaders);',
      '  return withCors(request, clientCors, toResponse(response, responseHeaders));',
      '}',
      '',
      'export async function POST(request: Request): Promise<Response> {',
      '  const responseHeaders: ResponseHeaders = {};',
      '  const response = await userinfo(deps, request, responseHeaders);',
      '  return withCors(request, clientCors, toResponse(response, responseHeaders));',
      '}',
      '',
      'async function userinfo(deps: ProviderDependencies, request: Request, responseHeaders: ResponseHeaders): Promise<EndpointResponse> {',
      '  // [respond] Respond',
      '  return respond(deps, request);',
      '}',
      '',
    ].join('\n');

    expect(dropUnusedParameters(route)).toBe(
      [
        'export async function GET(request: Request): Promise<Response> {',
        '  const response = await userinfo(deps, request);',
        '  return withCors(request, clientCors, toResponse(response));',
        '}',
        '',
        'export async function POST(request: Request): Promise<Response> {',
        '  const response = await userinfo(deps, request);',
        '  return withCors(request, clientCors, toResponse(response));',
        '}',
        '',
        'async function userinfo(deps: ProviderDependencies, request: Request): Promise<EndpointResponse> {',
        '  // [respond] Respond',
        '  return respond(deps, request);',
        '}',
        '',
      ].join('\n'),
    );
  });

  it('should not touch a function without owner blocks', () => {
    const source = ['function helper(value: string, unused: number): string {', '  return value;', '}', ''].join('\n');

    expect(dropUnusedParameters(source)).toBe(source);
  });

  it('should read past a return type that holds a type literal to find the body', () => {
    const source = [
      'export async function prepare(deps: Deps, edge: Edge): Promise<{ kind: string } | undefined> {',
      '  // [describe] Describe',
      '  return describe(deps);',
      '}',
      '',
    ].join('\n');

    expect(dropUnusedParameters(source)).toBe(source.replace('deps: Deps, edge: Edge', 'deps: Deps'));
  });
});

// The page beside a pipeline is another module: it learns what its pipeline no longer takes from the two texts.
describe('droppedParameters and dropArguments', () => {
  const before = [
    'export async function processAuthorizationRequest(',
    '  deps: ProviderDependencies,',
    '  request: Request,',
    '  edge: ProviderEdge,',
    '): Promise<AuthorizationOutcome> {',
    '  // [parse-request] Parse the request',
    '  return parse(deps, request);',
    '}',
    '',
  ].join('\n');

  it('should report the positions of the parameters a function lost', () => {
    expect([...droppedParameters(before, dropUnusedParameters(before))]).toEqual([['processAuthorizationRequest', [2]]]);
  });

  it('should report nothing for a module that kept its parameters', () => {
    expect(droppedParameters(before, before).size).toBe(0);
  });

  it('should take the arguments at those positions out of the calls of another module', () => {
    const page = '  return respond(c, await processAuthorizationRequest(dependenciesOf(c), c.req.raw, edgeOf(c)));\n';

    expect(dropArguments(page, new Map([['processAuthorizationRequest', [2]]]))).toBe(
      '  return respond(c, await processAuthorizationRequest(dependenciesOf(c), c.req.raw));\n',
    );
  });
});

describe('dropUnusedImports of some names', () => {
  it('should take the names nothing reads out of an import that keeps another name', () => {
    const source = [
      "import { dependenciesOf, edgeOf, type ProviderEdge } from '../handler.js';",
      '',
      'export function handle(c: Context) {',
      '  return run(dependenciesOf(c));',
      '}',
      '',
    ].join('\n');

    expect(dropUnusedImports(source)).toBe(
      source.replace("import { dependenciesOf, edgeOf, type ProviderEdge }", 'import { dependenciesOf }'),
    );
  });

  it('should keep one name per line in an import written over several lines', () => {
    const source = [
      'import {',
      '  first,',
      '  second,',
      '  third,',
      "} from './values.js';",
      '',
      'export const sum = first + third;',
      '',
    ].join('\n');

    expect(dropUnusedImports(source)).toBe(source.replace('  second,\n', ''));
  });
});
