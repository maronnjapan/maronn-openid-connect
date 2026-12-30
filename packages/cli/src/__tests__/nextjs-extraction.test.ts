import { describe, it, expect } from 'vitest';
import { DEFAULT_FEATURES } from '../registry.js';
import { extractProvider } from '../generate.js';
import type { ExtractionDefinition } from '../extract/templates.js';
import { rangesOf } from './step-ranges.js';

/**
 * A tiny app in the layout of apps/nextjs: a token pipeline that calls
 * its steps (one of them a step of the refresh-token feature) and the Route
 * Handler that names it, a login pipeline with the page module that calls it,
 * a route group of the par feature, the feature list and two db kinds.
 */
const DEFINITION: ExtractionDefinition = {
  sources: { app: { directory: 'unused', include: ['app'], exclude: [] } },
  frameworks: {
    nextjs: { source: 'app', root: 'app', layout: 'nextjs', files: {} },
  },
};

const ROUTE = [
  "import { tokenRoute } from '../_oidc-provider/endpoints/token/pipeline';",
  "import { routeHandlers } from '../_oidc-provider/nextjs';",
  '',
  'export const { POST } = routeHandlers(tokenRoute);',
  '',
].join('\n');

const PIPELINE = [
  "import { validateRefreshTokenGrant } from '../../features/refresh-token/steps/validate-refresh-token-grant';",
  "import { toResponse } from '../handler';",
  "import { parseRequest } from './steps/parse-request';",
  '',
  "export const tokenRoute = { path: '/token', handlers: { POST: answerToken } };",
  '',
  'async function answerToken(request: Request): Promise<Response> {',
  '  const responseHeaders: Record<string, string> = {};',
  '  const response = await token(request, responseHeaders);',
  '  return toResponse(response, responseHeaders);',
  '}',
  '',
  'async function token(request: Request, responseHeaders: Record<string, string>): Promise<string> {',
  '  const params = parseRequest(await request.text());',
  '',
  '  const refreshTokenRequest = await validateRefreshTokenGrant(params, responseHeaders);',
  '',
  '  return refreshTokenRequest ?? params;',
  '}',
  '',
].join('\n');

const ENDPOINT = [
  "import { defineEndpoint } from '../step';",
  '',
  'export const endpoint = defineEndpoint({',
  "  id: 'token',",
  '  order: 1,',
  "  label: 'Token',",
  "  path: '/token',",
  "  methods: ['POST'],",
  "  layer: 'api',",
  "  group: { id: 'token', label: 'Token' },",
  '  rearrangeable: true,',
  '  initial: [],',
  '  steps: [',
  "    'parse-request',",
  "    'validate-refresh-token-grant',",
  "    'respond',",
  '  ],',
  '  edges: { chain: true },',
  '});',
  '',
].join('\n');

/** A step file: its meta (the catalog reads it) and its function. */
function stepSource(meta: { id: string; endpoint?: string; feature?: string; function: string; produces: string[] }): string {
  return [
    "import { step } from '../../step';",
    '',
    'export const meta = step({',
    `  id: '${meta.id}',`,
    `  endpoint: '${meta.endpoint ?? 'token'}',`,
    ...(meta.feature === undefined ? [] : [`  feature: '${meta.feature}',`]),
    "  kind: 'validate',",
    `  label: '${meta.id}',`,
    `  function: '${meta.function}',`,
    '  consumes: [],',
    `  produces: [${meta.produces.map((name) => `'${name}'`).join(', ')}],`,
    '  removable: true,',
    '});',
    '',
    `export function ${meta.function}(...values: unknown[]): string { return String(values[0]); }`,
    '',
  ].join('\n');
}

const LOGIN_PIPELINE = [
  "import { rememberDevice } from '../../features/refresh-token/steps/remember-device';",
  "import { authenticateUser } from './steps/authenticate-user';",
  '',
  'export async function submitLogin(form: string, device: string): Promise<string> {',
  '  const user = authenticateUser(form);',
  '',
  '  rememberDevice(user, device);',
  '',
  '  return user;',
  '}',
  '',
].join('\n');

const LOGIN_ENDPOINT = ENDPOINT.replace("id: 'token'", "id: 'login'")
  .replace("path: '/token'", "path: '/login'")
  .replace("    'parse-request',\n    'validate-refresh-token-grant',\n", "    'authenticate-user',\n    'remember-device',\n");

const LOGIN_PAGE = [
  "import { submitLogin } from './pipeline';",
  '',
  'export async function answerLogin(request: Request): Promise<Response> {',
  "  return new Response(await submitLogin(await request.text(), request.headers.get('user-agent') ?? ''));",
  '}',
  '',
].join('\n');

const FEATURES = [
  "import type { Feature } from './feature';",
  "import { refreshToken } from './refresh-token/feature';",
  "import { par } from './par/feature';",
  '',
  'export const features: readonly Feature[] = [',
  '  refreshToken,',
  '  par,',
  '];',
  '',
].join('\n');

const SOURCE = new Map<string, string>([
  ['app/token/route.ts', ROUTE],
  ['app/_oidc-provider/endpoints/token/pipeline.ts', PIPELINE],
  ['app/_oidc-provider/endpoints/token/endpoint.ts', ENDPOINT],
  ['app/_oidc-provider/endpoints/login/pipeline.ts', LOGIN_PIPELINE],
  ['app/_oidc-provider/endpoints/login/endpoint.ts', LOGIN_ENDPOINT],
  ['app/_oidc-provider/endpoints/login/page.ts', LOGIN_PAGE],
  ['app/(par)/par/route.ts', 'export function POST(): Response { return new Response(); }\n'],
  ['app/_oidc-provider/endpoints/step.ts', 'export function step<M>(meta: M): M { return meta; }\nexport function defineEndpoint<E>(endpoint: E): E { return endpoint; }\n'],
  ['app/_oidc-provider/endpoints/token/steps/parse-request.ts', stepSource({ id: 'parse-request', function: 'parseRequest', produces: ['params'] })],
  ['app/_oidc-provider/endpoints/login/steps/authenticate-user.ts', stepSource({ id: 'authenticate-user', endpoint: 'login', function: 'authenticateUser', produces: ['user'] })],
  ['app/_oidc-provider/nextjs.ts', 'export function routeHandlers<H>(route: { handlers: H }): H { return route.handlers; }\n'],
  ['app/_oidc-provider/endpoints/handler.ts', 'export function toResponse(value: string, headers: Record<string, string> = {}): Response { return new Response(value, { headers }); }\n'],
  ['app/_oidc-provider/features/feature.ts', 'export interface Feature { id: string }\n'],
  ['app/_oidc-provider/features/enabled.ts', FEATURES],
  ['app/_oidc-provider/features/refresh-token/feature.ts', "export const refreshToken = { id: 'refresh-token' };\n"],
  [
    'app/_oidc-provider/features/refresh-token/steps/validate-refresh-token-grant.ts',
    stepSource({ id: 'validate-refresh-token-grant', feature: 'refresh-token', function: 'validateRefreshTokenGrant', produces: ['refreshTokenRequest'] }).replace(
      "'../../step'",
      "'../../../endpoints/step'",
    ),
  ],
  [
    'app/_oidc-provider/features/refresh-token/steps/remember-device.ts',
    stepSource({ id: 'remember-device', endpoint: 'login', feature: 'refresh-token', function: 'rememberDevice', produces: [] }).replace(
      "'../../step'",
      "'../../../endpoints/step'",
    ),
  ],
  ['app/_oidc-provider/features/par/feature.ts', "export const par = { id: 'par' };\n"],
  ['app/_oidc-provider/scopes.ts', 'export const CUSTOM_SCOPES: readonly string[] = [];\n'],
  ['app/_oidc-provider/db/index.ts', "export * from './kv/index';\n"],
  ['app/_oidc-provider/db/kv/index.ts', "export { createDatabase } from './instance';\n"],
  ['app/_oidc-provider/db/kv/instance.ts', 'export function createDatabase() { return {}; }\n'],
  ['app/_oidc-provider/db/sql/index.ts', 'export const kind = 2;\n'],
]);

const STEP_RANGES = new Map([
  [
    'app/_oidc-provider/endpoints/token/pipeline.ts',
    rangesOf(PIPELINE, [['parse-request', 'const params'], ['validate-refresh-token-grant', 'const refreshTokenRequest', 'refresh-token'], ['respond', 'return refreshTokenRequest']]),
  ],
  [
    'app/_oidc-provider/endpoints/login/pipeline.ts',
    rangesOf(LOGIN_PIPELINE, [['authenticate-user', 'const user'], ['remember-device', 'rememberDevice(', 'refresh-token'], ['respond', 'return user']]),
  ],
]);

function generateDemo(options: { refreshToken: boolean; par: boolean; db?: 'sql' | 'kv'; scopes?: string[] }) {
  const files = extractProvider({
    framework: 'nextjs',
    features: { ...DEFAULT_FEATURES, refreshToken: options.refreshToken, par: options.par },
    scopes: options.scopes ?? [],
    ...(options.db === undefined ? {} : { db: options.db }),
    definition: DEFINITION,
    sourceFiles: SOURCE,
    stepRanges: STEP_RANGES,
  });
  return new Map(files.map((file) => [file.path, file]));
}

describe('extractProvider for Next.js', () => {
  it('should keep the route group and the directory of an enabled feature', () => {
    const paths = [...generateDemo({ refreshToken: true, par: true, db: 'kv' }).keys()];

    expect(paths.filter((path) => path.includes('/par/'))).toEqual([
      '_oidc-provider/features/par/feature.ts',
      '(par)/par/route.ts',
    ]);
  });

  it('should leave out the route group and the directory of a disabled feature', () => {
    const paths = [...generateDemo({ refreshToken: true, par: false, db: 'kv' }).keys()];

    expect(paths.filter((path) => path.includes('/par/'))).toEqual([]);
  });

  it('should list only the enabled features in _oidc-provider/features/enabled.ts', () => {
    expect(generateDemo({ refreshToken: true, par: false, db: 'kv' }).get('_oidc-provider/features/enabled.ts')?.content).toBe(
      [
        "import type { Feature } from './feature';",
        "import { refreshToken } from './refresh-token/feature';",
        '',
        'export const features: readonly Feature[] = [',
        '  refreshToken,',
        '];',
        '',
      ].join('\n'),
    );
  });

  it('should keep the step of an enabled feature in a pipeline.ts, and the Route Handler that names it as it is', () => {
    const generated = generateDemo({ refreshToken: true, par: true, db: 'kv' });

    expect(generated.get('_oidc-provider/endpoints/token/pipeline.ts')?.content).toBe(PIPELINE);
    expect(generated.get('token/route.ts')?.content).toBe(ROUTE);
  });

  it('should remove the step of a disabled feature, leave the value a later step reads undefined and drop what only that step read', () => {
    expect(generateDemo({ refreshToken: false, par: true, db: 'kv' }).get('_oidc-provider/endpoints/token/pipeline.ts')?.content).toBe(
      [
        "import { toResponse } from '../handler';",
        "import { parseRequest } from './steps/parse-request';",
        '',
        "export const tokenRoute = { path: '/token', handlers: { POST: answerToken } };",
        '',
        'async function answerToken(request: Request): Promise<Response> {',
        '  const response = await token(request);',
        '  return toResponse(response);',
        '}',
        '',
        'async function token(request: Request): Promise<string> {',
        '  const params = parseRequest(await request.text());',
        '',
        '  const refreshTokenRequest = undefined;',
        '',
        '  return refreshTokenRequest ?? params;',
        '}',
        '',
      ].join('\n'),
    );
  });

  it('should remove the step of a disabled feature from a pipeline.ts and the argument its page passed for it', () => {
    const generated = generateDemo({ refreshToken: false, par: true, db: 'kv' });

    expect(generated.get('_oidc-provider/endpoints/login/pipeline.ts')?.content).toBe(
      [
        "import { authenticateUser } from './steps/authenticate-user';",
        '',
        'export async function submitLogin(form: string): Promise<string> {',
        '  const user = authenticateUser(form);',
        '',
        '  return user;',
        '}',
        '',
      ].join('\n'),
    );
    expect(generated.get('_oidc-provider/endpoints/login/page.ts')?.content).toBe(
      LOGIN_PAGE.replace(", request.headers.get('user-agent') ?? ''", ''),
    );
  });

  it('should leave the steps of a disabled feature out of endpoint.ts', () => {
    expect(generateDemo({ refreshToken: false, par: true, db: 'kv' }).get('_oidc-provider/endpoints/token/endpoint.ts')?.content).toBe(
      ENDPOINT.replace("    'validate-refresh-token-grant',\n", ''),
    );
  });

  it('should leave the step files of a disabled feature out', () => {
    const paths = [...generateDemo({ refreshToken: false, par: true, db: 'kv' }).keys()];

    expect(paths.filter((path) => path.includes('/steps/'))).toEqual([
      '_oidc-provider/endpoints/login/steps/authenticate-user.ts',
      '_oidc-provider/endpoints/token/steps/parse-request.ts',
    ]);
  });

  it('should move the files of the db kind into _oidc-provider/db/ in place of its index.ts', () => {
    const generated = generateDemo({ refreshToken: true, par: true, db: 'kv' });

    expect([...generated.keys()].filter((path) => path.startsWith('_oidc-provider/db/'))).toEqual([
      '_oidc-provider/db/index.ts',
      '_oidc-provider/db/instance.ts',
    ]);
    expect(generated.get('_oidc-provider/db/instance.ts')?.userOwned).toBe(true);
  });

  it('should write the --scope values into CUSTOM_SCOPES of _oidc-provider/scopes.ts', () => {
    expect(generateDemo({ refreshToken: true, par: true, db: 'kv', scopes: ['reports.read'] }).get('_oidc-provider/scopes.ts')?.content).toBe(
      "export const CUSTOM_SCOPES: readonly string[] = ['reports.read'];\n",
    );
  });
});
