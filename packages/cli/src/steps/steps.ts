/**
 * What `generate` writes for steps.config.ts: the types of the values each
 * position gives (step-values.ts), the first steps.config.ts, the calls in the
 * pipelines, and the routes. The CLI holds no code of the user: the generated
 * code imports steps.config.ts, which imports theirs.
 */
import { posix } from 'node:path';
import type { StepMeta } from '../extract/meta.js';
import { parseOwnerBlocks, type OwnerBlock } from '../extract/source.js';
import type { GeneratedFile } from '../generated-file.js';
import { STEPS_CONFIG_FILENAME, type ConfiguredRoute } from './config.js';
import type { StepValue } from './values.js';

/** Where the files of steps.config.ts sit in a layout, and the extension of its imports. */
export interface StepLayout {
  nextjs: boolean;
  /** '' or '_oidc-provider/'. */
  base: string;
  /** '.js' or ''. */
  extension: string;
}

export function stepLayoutOf(layout: 'hono' | 'nextjs'): StepLayout {
  return layout === 'nextjs'
    ? { nextjs: true, base: '_oidc-provider/', extension: '' }
    : { nextjs: false, base: '', extension: '.js' };
}

/** A place a function can run at: right after a step. */
export interface StepPosition {
  /** The id of the step. */
  id: string;
  label: string;
  /** The values this step adds. */
  adds: readonly StepValue[];
  /** Every value available here. */
  values: readonly StepValue[];
  block: OwnerBlock;
}

export interface StepEndpoint {
  id: string;
  path: string;
  order: number;
  positions: readonly StepPosition[];
}

const CALL_NOTE = `(custom) ${STEPS_CONFIG_FILENAME}`;

const pascalCase = (id: string): string => id.replace(/(^|-)(\w)/g, (_match, _dash, letter: string) => letter.toUpperCase());

/**
 * The variables a block gives a value, at its own indentation: a declaration
 * (also of a pattern), or an assignment to an earlier `let`. The
 * `const <name> = undefined;` a removed feature leaves gives none.
 */
export function variablesGivenBy(lines: readonly string[], block: OwnerBlock): string[] {
  const names: string[] = [];
  for (let index = block.startLine + 1; index <= block.endLine; index += 1) {
    const line = lines[index] ?? '';
    const code = line.slice(block.indent.length);
    if (!line.startsWith(block.indent) || /^\s/.test(code)) continue;
    const pattern = /^(?:const|let) \{ ([^}]*) \} =/.exec(code);
    const single = /^(?:(?:const|let) )?([\w$]+)(?:: [^=]+)? (?:\?\?)?=(?!=)\s*(.*)$/.exec(code);
    if (pattern) names.push(...(pattern[1] ?? '').split(',').map((name) => (name.split(':').at(-1) ?? '').trim()).filter((name) => name !== ''));
    else if (single && single[2] !== 'undefined;') names.push(single[1] ?? '');
  }
  return names;
}

/**
 * The positions of an endpoint in the order of its code, with the values of
 * each. source: the pipeline.ts without the blocks this generation leaves out
 * and in its order, before the bindings nothing reads are dropped, so a value
 * only a function of the user reads is still there.
 */
export function positionsOf(source: string, steps: readonly StepMeta[], values: readonly StepValue[]): StepPosition[] {
  const lines = source.split('\n');
  const given = new Set<string>();
  const available: StepValue[] = [];
  const positions: StepPosition[] = [];
  for (const block of parseOwnerBlocks(source)) {
    for (const name of variablesGivenBy(lines, block)) given.add(name);
    const adds = values.filter((value) => !available.includes(value) && given.has(value.read.split('.')[0] ?? ''));
    available.push(...adds);
    const step = steps.find((candidate) => candidate.id === block.id);
    // Nothing runs after a step that answers the request.
    if (step === undefined || step.kind === 'respond') continue;
    positions.push({ id: block.id, label: step.label, adds, values: [...available], block });
  }
  return positions;
}

/** The expression that names the functions of a position, in the generated code. */
export function functionsAt(path: string, id: string): string {
  return `steps['${path}']?.['${id}']`;
}

/** The pipeline with a call of the functions after each filled position. */
export function insertCalls(
  source: string,
  endpoint: Pick<StepEndpoint, 'id' | 'path' | 'positions'>,
  isFilled: (id: string) => boolean,
): string {
  const lines = source.split('\n');
  for (const { id, block, values } of endpoint.positions.filter((position) => isFilled(position.id)).reverse()) {
    // The keys are quoted until finishCalls(): a bare key would look like a
    // read of the variable of the same name to dropUnusedBindings().
    const input = values.map(({ name, read }) => (name === read ? name : `'${name}': ${read}`)).join(', ');
    const call = [
      `// [after-${id}] ${CALL_NOTE}`,
      `for (const run of ${functionsAt(endpoint.path, id)} ?? []) {`,
      `  const response = await run(${input === '' ? '{}' : `{ ${input} }`});`,
      // The pipeline of /authorize returns an AuthorizationOutcome, the others an EndpointResponse.
      `  if (response) return ${endpoint.id === 'authorize' ? "{ kind: 'response', response }" : 'response'};`,
      '}',
    ];
    lines.splice(block.endLine + 1, 0, '', ...call.map((line) => block.indent + line));
  }
  return lines.join('\n');
}

/** A generated file with its calls finished: plain keys, and the import of steps.config.ts. */
export function finishCalls(file: GeneratedFile, { base, extension }: StepLayout): GeneratedFile {
  if (!file.content.includes(CALL_NOTE)) return file;
  const from = posix.relative(posix.dirname(file.path), `${base}steps.config`);
  const content = file.content.replace(/^ *const response = await run\(\{.*$/gm, (line) => line.replace(/'(\w+)': /g, '$1: '));
  return { ...file, content: `import steps from '${from}${extension}';\n${content}` };
}

/**
 * The calls a generated file makes for steps.config.ts that another text of
 * the file does not: the functions of a position, or the custom routes.
 */
export function callsMissingFrom(text: string, generated: GeneratedFile): string[] {
  const calls = [...generated.content.matchAll(/^ *for \(const run of (steps\['[^']+'\]\?\.\['[^']+'\]) \?\? \[\]\) \{$/gm)].map((match) => match[1] ?? '');
  const registered = new Set(routeNamesIn(text));
  const routes = generated.path === 'features/enabled.ts' ? routeNamesIn(generated.content).filter((name) => !registered.has(name)) : [];
  return [...new Set([...calls.filter((call) => !text.includes(call)), ...routes])];
}

/**
 * The name of a route in custom-routes.ts. It is made from the path alone, so
 * a route.ts left from an earlier run never names the function of another route.
 */
function routeNameOf(path: string): string {
  const escaped = path.replace(/[^A-Za-z0-9/]/g, (char) => `$${char.charCodeAt(0).toString(16)}`);
  return `customRoute${escaped.replaceAll('/', '_')}`;
}

function routeNamesIn(code: string): string[] {
  return code.match(/\bcustomRoute_[\w$]+/g) ?? [];
}

/** step-values.ts: one interface per step that adds a value, each extending the one before it. */
export function renderStepValues(endpoints: readonly StepEndpoint[], { extension }: StepLayout): string {
  const interfaces: string[] = [];
  const paths = endpoints.map((endpoint) => {
    let current = 'NoValues';
    const rows = endpoint.positions.map((position) => {
      if (position.adds.length > 0) {
        const name = `${pascalCase(endpoint.id)}After${pascalCase(position.id)}`;
        const fields = position.adds.map((value) => `  /** ${value.meaning} */\n  ${value.name}: ${value.type};`).join('\n');
        interfaces.push(
          `/** \`${endpoint.path}\` の \`${position.id}\` の後で使える値。 */\nexport interface ${name}${current === 'NoValues' ? '' : ` extends ${current}`} {\n${fields}\n}\n`,
        );
        current = name;
      }
      return `    /** ${position.label} */\n    '${position.id}'?: Insert<${current}>;`;
    });
    return `  '${endpoint.path}'?: {\n${rows.join('\n')}\n  };`;
  });
  return `import type { EndpointResponse } from './endpoints/response${extension}';
import type { ProviderRequest } from './http${extension}';

/** 差し込む関数の戻り値。応答を返すとリクエストの処理はそこで終わり、undefined なら次へ進む。 */
export type StepResult = EndpointResponse | undefined;
/** 使える値がない位置で受け取る引数。 */
export type NoValues = Readonly<Record<never, never>>;
type Insert<Values> = readonly ((values: Values) => StepResult | Promise<StepResult>)[];

${interfaces.join('\n')}
/** 足すルート。 */
export interface CustomRoute {
  /** OP のほかのルートと重ならない絶対パス。 */
  path: string;
  methods: readonly ('GET' | 'POST')[];
  run: (request: ProviderRequest) => EndpointResponse | Promise<EndpointResponse>;
}

/** ステップの名前ごとに、その直後に動かす関数を並べる。 */
export interface StepConfig {
${paths.join('\n')}
  routes?: readonly CustomRoute[];
}

/** 設定をそのまま返す。書いた位置から、関数の引数の型が決まる。 */
export function defineSteps(config: StepConfig): StepConfig {
  return config;
}
`;
}

/** The first steps.config.ts: every position in order, empty. functionsOf: what to write in an array instead. */
export function renderStepsConfig(
  endpoints: readonly StepEndpoint[],
  { extension }: StepLayout,
  functionsOf: (position: StepPosition) => string = () => '',
): string {
  const paths = endpoints.map(
    ({ path, positions }) => `  '${path}': {\n${positions.map((position) => `    '${position.id}': [${functionsOf(position)}],`).join('\n')}\n  },`,
  );
  return `import { defineSteps } from './step-values${extension}';

// ステップの名前の配列に関数を書くと、その関数はそのステップの直後に動く。
// 書いた後に \`maronn-oidc generate --update\` を実行すると、呼び出しが生成コードに入る。
export default defineSteps({
${paths.join('\n')}
  routes: [],
});
`;
}

/** The paths the generated files answer: those of a ProviderRoute, or, in Next.js, the place of a route.ts or page.tsx. */
export function pathsOf(files: readonly GeneratedFile[], { nextjs }: StepLayout): string[] {
  return files.flatMap(({ path, content }) => {
    if (!nextjs) return [...content.matchAll(/\bpath: '(\/[^']+)'/g)].map((match) => match[1] ?? '');
    if (path.startsWith('_') || !/(^|\/)(route\.ts|page\.tsx)$/.test(path)) return [];
    return [`/${posix.dirname(path).split('/').filter((segment) => !/^\(.*\)$/.test(segment)).join('/')}`];
  });
}

/** The files with the routes added: custom-routes.ts, and their registration. */
export function addRoutes(files: readonly GeneratedFile[], routes: readonly ConfiguredRoute[], layout: StepLayout): GeneratedFile[] {
  if (routes.length === 0) return [...files];
  const { nextjs, base, extension } = layout;
  const names = routes.map(({ path }) => routeNameOf(path));
  const definitions = routes.map(
    ({ path, methods }, index) => `export const ${names[index]} = {
  path: '${path}',
  handlers: { ${methods.map((method) => `${method}: (input: EndpointInput) => answer('${path}', input)`).join(', ')} },
} satisfies ProviderRoute;
`,
  );
  const module: GeneratedFile = {
    path: `${base}custom-routes.ts`,
    content: `import { toResponse, type EndpointInput, type ProviderResponse, type ProviderRoute } from './endpoints/handler${extension}';
import steps from './steps.config${extension}';

/** steps.config.ts のルートの関数を呼び、その応答を返す。 */
async function answer(path: string, { request }: EndpointInput): Promise<ProviderResponse> {
  const route = steps.routes?.find((candidate) => candidate.path === path);
  if (route === undefined) throw new Error(\`steps.config.ts has no route \${path}\`);
  return toResponse(await route.run(request));
}

${definitions.join('\n')}`,
  };
  if (nextjs) {
    const pages = routes.map(({ path, methods }, index): GeneratedFile => {
      const file = `${path.slice(1)}/route.ts`;
      const to = (target: string) => posix.relative(posix.dirname(file), base + target);
      return {
        path: file,
        content: `import { ${names[index]} } from '${to('custom-routes')}';
import { routeHandlers } from '${to('nextjs')}';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { ${methods.join(', ')} } = routeHandlers(${names[index]});
`,
      };
    });
    return [...files, module, ...pages];
  }
  const registered = files.map((file) => {
    if (file.path !== 'features/enabled.ts') return file;
    const content = file.content
      // Functions, as a $ of a name would be read as a pattern in a replacement text.
      .replace(/^import /m, () => `import { ${names.join(', ')} } from '../custom-routes.js';\nimport `)
      .replace(/\n\];\s*$/, () => `\n  { id: 'custom-routes', routes: [${names.join(', ')}] },\n];\n`);
    if (!content.includes("id: 'custom-routes'")) throw new Error('features/enabled.ts does not end with the list of the features');
    return { ...file, content };
  });
  return [...registered, module];
}
