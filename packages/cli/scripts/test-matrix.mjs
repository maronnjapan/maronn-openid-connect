/**
 * Type-check the providers the CLI generates, combination by combination.
 *
 * The apps under apps/ run with every feature on; the generator removes the
 * features a run leaves out. That a combination still compiles is checked
 * here, and only here: each combination is generated into .matrix/<name>/
 * and one `tsc --noEmit` checks them all, with experimental and google-login
 * resolved to their dist/ through tsconfig paths (run `pnpm run build` at the
 * repository root first). core is not resolved: every combination holds its
 * copy in core/ (_oidc-provider/core/ for Next.js), so an import of the core
 * package left in the output fails here. Nothing compares the generated text.
 *
 * Combinations: the default, everything off, each feature alone (with what
 * it requires), every feature on, --db sql / --db kv, custom scopes, for
 * hono, express, fastify and nextjs; and three --flow documents (a reordered
 * token endpoint; every removable step left out; the same without the step only
 * those call) for each of them.
 * The default, everything off, every feature on and the --flow combinations are
 * generated once more with a function after every step that takes every value
 * step-values.ts gives there (<name>-steps), and a route: this is what checks
 * the types of src/steps/values.ts against the code.
 * The FAPI 2.0 preset also goes through the CLI with each signing option.
 * Next.js combinations are checked with the JSX of React and the types of
 * Next.js.
 *
 * Usage: node scripts/test-matrix.mjs   (pnpm --filter @maronn-openid-connect/cli test:matrix)
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));
const repositoryRoot = join(packageRoot, '..', '..');
const matrixRoot = join(packageRoot, '.matrix');

const { extractProvider, generateProvider } = await import(join(packageRoot, 'dist/generate.js'));
const { renderStepsConfig, stepLayoutOf } = await import(join(packageRoot, 'dist/steps/steps.js'));
const { DEFAULT_FEATURES, FEATURE_CONFIG_KEYS, FEATURE_REGISTRY, featureKeyOf } = await import(
  join(packageRoot, 'dist/registry.js')
);

const { buildOpFlow } = await import(join(packageRoot, 'dist/flow/build.js'));
const { resolveFlowSelection } = await import(join(packageRoot, 'dist/flow/flow-file.js'));

const FRAMEWORKS = ['hono', 'express', 'fastify', 'nextjs'];

/**
 * The steps of three flow documents, checked by flow-file.ts like a --flow
 * file: the token endpoint with the subject resolved after the refresh token
 * decision, every rearrangeable endpoint without its removable steps, and the
 * same without the step only two of those call (the authorization code of
 * /authorize).
 */
function flowSteps(features) {
  const flow = buildOpFlow({ features });
  const token = flow.endpoints.find((endpoint) => endpoint.id === 'token');
  const order = token.steps.map((step) => step.id);
  const subject = order.indexOf('resolve-subject');
  const decision = order.indexOf('decide-refresh-token-issuance');
  [order[subject], order[decision]] = [order[decision], order[subject]];
  const reordered = resolveFlowSelection({
    ...flow,
    endpoints: flow.endpoints.map((endpoint) =>
      endpoint.id === 'token' ? { ...endpoint, steps: order.map((id) => ({ id })) } : endpoint,
    ),
  }).steps;
  const without = (removed) => resolveFlowSelection({
    ...flow,
    endpoints: flow.endpoints.map((endpoint) =>
      endpoint.rearrangeable ? { ...endpoint, steps: endpoint.steps.filter((step) => !removed(step, endpoint)) } : endpoint,
    ),
  }).steps;
  const minimal = without((step) => step.removable);
  const uncalled = without((step, endpoint) => step.removable || (endpoint.id === 'authorize' && step.id === 'issue-authorization-code'));
  return { reordered, minimal, uncalled };
}

function allOff() {
  return Object.fromEntries(FEATURE_CONFIG_KEYS.map((key) => [key, false]));
}

function withFeature(features, id) {
  const entry = FEATURE_REGISTRY.find((candidate) => candidate.id === id);
  const result = { ...features, [featureKeyOf(id)]: true };
  for (const required of entry.requires) Object.assign(result, withFeature(result, required));
  return result;
}

/** The combinations of one framework: name → generate options. */
function combinationsOf(framework) {
  const combinations = new Map([
    ['default', { features: { ...DEFAULT_FEATURES } }],
    ['none', { features: allOff() }],
    ['all', { features: Object.fromEntries(FEATURE_CONFIG_KEYS.map((key) => [key, true])) }],
    ['db-sql', { features: { ...DEFAULT_FEATURES }, db: 'sql' }],
    ['db-kv', { features: { ...DEFAULT_FEATURES }, db: 'kv' }],
    ['all-db-sql', { features: Object.fromEntries(FEATURE_CONFIG_KEYS.map((key) => [key, true])), db: 'sql' }],
    ['scopes', { features: { ...DEFAULT_FEATURES }, scopes: ['reports.read', 'reports.write'] }],
  ]);
  for (const entry of FEATURE_REGISTRY) {
    combinations.set(`only-${entry.id}`, { features: withFeature(allOff(), entry.id) });
  }
  const everything = Object.fromEntries(FEATURE_CONFIG_KEYS.map((key) => [key, true]));
  const flowDocuments = [['default', { ...DEFAULT_FEATURES }], ['all', everything]];
  for (const [name, features] of flowDocuments) {
    const { reordered, minimal, uncalled } = flowSteps(features);
    combinations.set(`flow-reordered-${name}`, { features, steps: reordered });
    combinations.set(`flow-minimal-${name}`, { features, steps: minimal });
    combinations.set(`flow-uncalled-${name}`, { features, steps: uncalled });
  }
  return [...combinations].map(([name, options]) => ({ name: `${framework}-${name}`, framework, ...options }));
}

function writeFiles(directory, files) {
  for (const file of files) {
    const path = join(directory, file.path);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, file.content);
  }
}

/**
 * A steps.config.ts with, after every step, a function that can answer and
 * reads every value available there, one that gives a value to those after it,
 * and one of a type written elsewhere; and a route.
 */
function filledStepsConfig(framework, stepEndpoints) {
  const readAll = ({ values }) => {
    const names = [...values.map((value) => value.name), 'results'].join(', ');
    return `{ run: ({ ${names} }) => ([${names}].length > 99 ? { status: 403 } : undefined), canRespond: true }, ({ results }) => ({ count: Number(results.count ?? 0) + 1 }), findTenant`;
  };
  return renderStepsConfig(stepEndpoints, stepLayoutOf(framework === 'nextjs' ? 'nextjs' : 'hono'), readAll)
    .replace('routes: []', "routes: [{ path: '/acme/status', methods: ['GET', 'POST'], run: ({ method }) => ({ status: 200, body: { method } }) }]")
    .replace('export default ', 'interface Tenant { tenant: string }\nconst findTenant = async (): Promise<Tenant | null> => null;\n\nexport default ');
}

const WITH_STEPS = /-(default|none|all|flow-(reordered|minimal|uncalled)-(default|all))$/;

rmSync(matrixRoot, { recursive: true, force: true });
const combinations = FRAMEWORKS.flatMap(combinationsOf);
let stepsCount = 0;
for (const combination of combinations) {
  const options = {
    framework: combination.framework,
    features: combination.features,
    scopes: combination.scopes ?? [],
    ...(combination.db === undefined ? {} : { db: combination.db }),
    ...(combination.steps === undefined ? {} : { steps: combination.steps }),
  };
  const { files, stepEndpoints } = generateProvider(options);
  writeFiles(join(matrixRoot, combination.name), files);
  if (!WITH_STEPS.test(combination.name)) continue;
  const stepsConfig = filledStepsConfig(combination.framework, stepEndpoints);
  writeFiles(join(matrixRoot, `${combination.name}-steps`), extractProvider({ ...options, stepsConfig }));
  stepsCount++;
}

// Exercise the actual command, including the configuration of the generated files.
let providerCount = combinations.length + stepsCount;
for (const framework of FRAMEWORKS) {
  for (const signing of ['', 'request-object', 'jarm', 'request-object,jarm']) {
    const output = join(matrixRoot, framework + '-fapi2-' + (signing || 'default'));
    execFileSync(process.execPath, [
      join(packageRoot, 'dist/index.js'), 'generate', framework, '--fapi2', '--output', output,
      ...(signing ? ['--enable', signing] : []),
    ]);
    providerCount++;
  }
}

const dist = (path) => join(repositoryRoot, 'packages', path);
// The packages the generated code installs from npm. core is not one of them.
const workspacePaths = {
  '@maronn-openid-connect/experimental/*': [dist('experimental/dist/*/index.d.ts')],
  '@maronn-openid-connect/google-login': [dist('google-login/dist/index.d.ts')],
  '@maronn-openid-connect/google-login/sign-in': [dist('google-login/dist/sign-in.d.ts')],
};
const compilerOptions = {
  target: 'ES2022',
  lib: ['ES2022', 'DOM', 'DOM.Iterable'],
  module: 'ESNext',
  moduleResolution: 'bundler',
  strict: true,
  noUnusedLocals: true,
  noUnusedParameters: true,
  noFallthroughCasesInSwitch: true,
  isolatedModules: true,
  skipLibCheck: true,
  noEmit: true,
  typeRoots: [join(packageRoot, 'node_modules/@types')],
  paths: workspacePaths,
};
const projects = [
  {
    name: 'tsconfig.hono.json',
    compilerOptions: { ...compilerOptions, types: ['node'], jsx: 'react-jsx', jsxImportSource: 'hono/jsx' },
    include: FRAMEWORKS.filter((framework) => framework !== 'nextjs').flatMap((framework) => [
      `${framework}-*/**/*.ts`,
      `${framework}-*/**/*.tsx`,
    ]),
  },
  {
    name: 'tsconfig.nextjs.json',
    compilerOptions: { ...compilerOptions, types: ['node', 'react', 'react-dom'], jsx: 'react-jsx' },
    // TypeScript's ** skips directories whose name starts with a dot, such as
    // the discovery route under .well-known/: name them.
    include: ['nextjs-*/**/*.ts', 'nextjs-*/**/*.tsx', 'nextjs-*/.well-known/**/*.ts'],
  },
];
for (const project of projects) {
  writeFileSync(
    join(matrixRoot, project.name),
    `${JSON.stringify({ compilerOptions: project.compilerOptions, include: project.include }, null, 2)}\n`,
  );
}

console.log(`Type-checking ${providerCount} generated providers in ${matrixRoot} ...`);
try {
  for (const project of projects) {
    execFileSync(join(packageRoot, 'node_modules/.bin/tsc'), ['--noEmit', '-p', join(matrixRoot, project.name)], {
      stdio: 'inherit',
    });
  }
} catch {
  console.error('\nA generated combination does not compile: the errors above name its directory under .matrix/.');
  process.exit(1);
}
console.log(`All ${providerCount} combinations compile.`);
