import { describe, it, expect } from 'vitest';
import { dropUnusedBindings, dropUnusedImports, markUnreadParameters, transformRouteHandler } from '../generate.js';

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

  // The mapper of /authorize serves the parse block, which stays, and the prompt=none and SSO blocks, which a flow can remove.
  it('should drop only the names nothing reads from an import whose other names are still read', () => {
    const source = [
      "import { authorizationHttpRequestOf, sessionRequestInputOf } from './request.js';",
      '',
      'export async function process(request: Request) {',
      '  return authorizationHttpRequestOf(request);',
      '}',
      '',
    ].join('\n');

    expect(dropUnusedImports(source)).toBe(
      source.replace(
        "import { authorizationHttpRequestOf, sessionRequestInputOf } from './request.js';",
        "import { authorizationHttpRequestOf } from './request.js';",
      ),
    );
  });

  it('should keep one entry per line, the type modifiers and the aliases of a named list over several lines', () => {
    const source = [
      'import {',
      '  type ProviderEdge,',
      '  sessionRequestInputOf as sessionOf,',
      '  authorizationHttpRequestOf as httpOf,',
      "} from './request.js';",
      "import fallback, { unread } from './fallback.js';",
      '',
      'export function process(request: Request, edge: ProviderEdge) {',
      '  return [httpOf(request), fallback(edge)];',
      '}',
      '',
    ].join('\n');

    expect(dropUnusedImports(source)).toBe(
      [
        'import {',
        '  type ProviderEdge,',
        '  authorizationHttpRequestOf as httpOf,',
        "} from './request.js';",
        "import fallback from './fallback.js';",
        '',
        'export function process(request: Request, edge: ProviderEdge) {',
        '  return [httpOf(request), fallback(edge)];',
        '}',
        '',
      ].join('\n'),
    );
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

// A project built with noUnusedParameters rejects a parameter only a removed block read.
describe('markUnreadParameters', () => {
  it('should prefix with an underscore a parameter of the function with the blocks that its body no longer reads', () => {
    const source = [
      'async function token(deps: Deps, request: Request, responseHeaders: ResponseHeaders): Promise<EndpointResponse> {',
      '  try {',
      '    // [parse-request] Parse the request',
      '    const params = parse(await read(request));',
      '',
      '    // [respond] Respond',
      '    return respond(deps, params);',
      '  } catch (error) {',
      '    return respondError(error);',
      '  }',
      '}',
      '',
    ].join('\n');

    expect(markUnreadParameters(source)).toBe(
      source.replace('responseHeaders: ResponseHeaders)', '_responseHeaders: ResponseHeaders)'),
    );
  });

  it('should leave the function as it is when its body reads every parameter', () => {
    const source = [
      'export async function token(deps: Pick<Deps, "a" | "b">, input: Record<string, string>, headers: Headers): Promise<{ status: number }> {',
      '  // [respond] Respond',
      '  return respond(deps, input, headers);',
      '}',
      '',
    ].join('\n');

    expect(markUnreadParameters(source)).toBe(source);
  });

  it('should split the parameters at the commas outside their type arguments', () => {
    const source = [
      'function token(deps: Pick<Deps, "a" | "b">, input: Record<string, string>, callback: (a: number, b: number) => void, unread: Map<string, number>) {',
      '  // [respond] Respond',
      '  return respond(deps, input, callback);',
      '}',
      '',
    ].join('\n');

    expect(markUnreadParameters(source)).toBe(source.replace('unread: Map', '_unread: Map'));
  });

  // The route handler of a framework is an arrow function: its parameters are not the blocks' to mark.
  it('should leave the parameters of an arrow function with the blocks as they are', () => {
    const source = [
      "app.post('/', async (c, next) => {",
      '  // [respond] Respond',
      '  return c.json({});',
      '});',
      '',
    ].join('\n');

    expect(markUnreadParameters(source)).toBe(source);
  });

  it('should leave a parameter already marked, a pattern and a rest parameter as they are', () => {
    const source = [
      'function token(_unread: string, { a }: { a: string }, ...rest: string[]) {',
      '  // [respond] Respond',
      '  return respond();',
      '}',
      '',
    ].join('\n');

    expect(markUnreadParameters(source)).toBe(source);
  });
});

describe('transformRouteHandler', () => {
  it('should leave undefined the value of a removed block that a later block reads only inside a template expression', () => {
    const route = [
      'export async function POST(request: Request) {',
      '  // [read-host] (feature: demo) Read the host',
      '  const host = new URL(request.url).host;',
      '',
      '  // [respond] Respond',
      '  return Response.json({ issuer: `https://${host}` });',
      '}',
      '',
    ].join('\n');
    const endpoint = [
      'export const endpoint = defineEndpoint({',
      '  steps: [',
      "    { id: 'read-host', feature: 'demo', consumes: [], produces: ['host'] },",
      "    { id: 'respond', consumes: ['host'], produces: [] },",
      '  ],',
      '});',
      '',
    ].join('\n');

    // The removed block was the only reader of request, so the parameter is marked unread too.
    expect(transformRouteHandler(route, new Set(), endpoint)).toBe(
      [
        'export async function POST(_request: Request) {',
        '  const host = undefined;',
        '',
        '  // [respond] Respond',
        '  return Response.json({ issuer: `https://${host}` });',
        '}',
        '',
      ].join('\n'),
    );
  });

  it('should mark the parameter of the function that only a removed block read', () => {
    const route = [
      'async function token(request: Request, responseHeaders: ResponseHeaders): Promise<Response> {',
      '  // [require-nonce] (feature: demo) Require a nonce',
      '  await requireNonce(request, responseHeaders);',
      '',
      '  // [respond] Respond',
      '  return respond(request);',
      '}',
      '',
    ].join('\n');
    const endpoint = [
      'export const endpoint = defineEndpoint({',
      '  steps: [',
      "    { id: 'require-nonce', feature: 'demo', consumes: ['responseHeaders'], produces: [] },",
      "    { id: 'respond', consumes: [], produces: [] },",
      '  ],',
      '});',
      '',
    ].join('\n');

    expect(transformRouteHandler(route, new Set(), endpoint).split('\n')[0]).toBe(
      'async function token(request: Request, _responseHeaders: ResponseHeaders): Promise<Response> {',
    );
  });
});
