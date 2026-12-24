/**
 * What `generate` writes for steps.config.ts: the types of the values each
 * position gives (step-values.ts), the first steps.config.ts, the calls in the
 * pipelines, and the routes. The CLI holds no code of the user: the generated
 * code imports steps.config.ts, which imports theirs.
 */
import { posix } from 'node:path';
import type { StepMeta } from '../extract/meta.js';
import { parseImports, parseOwnerBlocks, type OwnerBlock } from '../extract/source.js';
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
  /** Every value available here. */
  values: readonly StepValue[];
  /** Where the code continues after the step: twice for a step that both the GET and the POST of a screen run. */
  places: readonly StepPlace[];
}

export interface StepPlace {
  /** The call goes after this line (0-based). */
  line: number;
  indent: string;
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

/** The line that starts the function a line is in. */
function functionOf(lines: readonly string[], line: number): number {
  let start = line;
  while (start > 0 && !/^(?:export )?(?:async )?function /.test(lines[start] ?? '')) start -= 1;
  return start;
}

const indentOf = (line: string): number => line.length - line.trimStart().length;

/** The last line of a step, with the steps nested in it: a block of parseOwnerBlocks() ends at the first nested marker. */
function lastLineOf(lines: readonly string[], block: OwnerBlock, blocks: readonly OwnerBlock[]): number {
  let last = block.endLine;
  for (let index = last + 1; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (line.trim() === '') continue;
    const marker = blocks.find(({ startLine }) => startLine === index);
    if (indentOf(line) < block.indent.length || (marker !== undefined && marker.indent.length <= block.indent.length)) break;
    last = index;
  }
  return last;
}

/**
 * The line a call goes after: the last one of the step. Where the block ends
 * in a return of its own, nothing after it runs, so it is the line before the
 * paragraph of that return; undefined when the step itself is what is returned.
 */
function lineAfterStep(lines: readonly string[], block: OwnerBlock, last: number): number | undefined {
  const startsAtIndent = (index: number) => indentOf(lines[index] ?? '') === block.indent.length;
  let statement = last;
  while (statement > block.startLine && !(startsAtIndent(statement) && /^\s*[\w$/]/.test(lines[statement] ?? ''))) statement -= 1;
  if (!/^\s*return\b/.test(lines[statement] ?? '')) return last;
  for (let index = statement - 1; index > block.startLine; index -= 1) {
    if ((lines[index] ?? '').trim() !== '' || !startsAtIndent(index + 1)) continue;
    while ((lines[index] ?? '').trim() === '') index -= 1;
    return index;
  }
  return undefined;
}

/**
 * The positions of an endpoint in the order of its code, with the values of
 * each. source: the file of its blocks without those this generation leaves
 * out and in its order, before the bindings nothing reads are dropped, so a
 * value only a function of the user reads is still there.
 */
export function positionsOf(source: string, steps: readonly StepMeta[], values: readonly StepValue[]): StepPosition[] {
  const lines = source.split('\n');
  const blocks = parseOwnerBlocks(source).map((block) => ({ ...block, last: 0, start: 0 }));
  for (const block of blocks) {
    block.last = lastLineOf(lines, block, blocks);
    block.start = functionOf(lines, block.startLine);
  }
  const positions = new Map<string, StepPosition>();
  for (const block of blocks) {
    const step = steps.find((candidate) => candidate.id === block.id);
    // Nothing runs after a step that answers the request.
    if (step === undefined || step.kind === 'respond') continue;
    const line = lineAfterStep(lines, block, block.last);
    if (line === undefined) continue;
    // A step that is not over here (this one is nested in it) has given nothing yet.
    const over = blocks.filter(
      (other) => other === block || (other.start === block.start && other.last < block.startLine && block.indent.startsWith(other.indent)),
    );
    const given = new Set(over.flatMap((other) => variablesGivenBy(lines, other)));
    const available = values.filter((value) => given.has(value.read.split('.')[0] ?? ''));
    const same = positions.get(block.id);
    positions.set(block.id, {
      id: block.id,
      label: step.label,
      values: same === undefined ? available : same.values.filter((value) => available.includes(value)),
      places: [...(same?.places ?? []), { line, indent: block.indent }],
    });
  }
  return [...positions.values()];
}

/** The expression that names the functions of a position, in the generated code. */
export function functionsAt(path: string, id: string): string {
  return `steps['${path}']?.['${id}']`;
}

/**
 * How the function that holds the blocks returns the response of a function
 * of the user: the pipeline of an endpoint returns it as it is, that of a
 * screen as an outcome its page answers with, and a page as what it sends.
 */
export type ReturnForm = 'response' | 'outcome' | 'page';

const RETURNED: Readonly<Record<ReturnForm, (name: string) => string>> = {
  response: (name) => name,
  outcome: (name) => `{ kind: 'response', response: ${name} }`,
  page: (name) => `toResponse(${name})`,
};

/** The file of the blocks with a call of the functions after each filled position. */
export function insertCalls(
  source: string,
  { path, positions }: Pick<StepEndpoint, 'path' | 'positions'>,
  returns: ReturnForm,
  isFilled: (id: string) => boolean,
): string {
  const lines = source.split('\n');
  const calls = positions
    .filter((position) => isFilled(position.id))
    .flatMap(({ id, values, places }) =>
      places.map(({ line, indent }) => {
        // The keys are quoted until finishCalls(): a bare key would look like a
        // read of the variable of the same name to dropUnusedBindings().
        const input = values.map(({ name, read }) => (name === read ? name : `'${name}': ${read}`)).join(', ');
        const answer = `after${pascalCase(id)}`;
        const call = [
          `// [after-${id}] ${CALL_NOTE}`,
          `const ${answer} = await runSteps(${functionsAt(path, id)}, ${input === '' ? '{}' : `{ ${input} }`}, results);`,
          `if (${answer}) return ${RETURNED[returns](answer)};`,
        ];
        return { line, text: ['', ...call.map((text) => indent + text)] };
      }),
    );
  // What the functions of a request return is kept in the function that holds their steps.
  const starts = new Set(calls.map(({ line }) => functionOf(lines, line)));
  const declarations = [...starts].map((start) => ({
    line: lines.findIndex((text, index) => index >= start && text.endsWith('{')),
    text: ['  const results: StepResults = {};'],
  }));
  for (const { line, text } of [...calls, ...declarations].sort((a, b) => b.line - a.line)) lines.splice(line + 1, 0, ...text);
  return lines.join('\n');
}

/** A generated file with its calls finished: plain keys, and the imports they need. */
export function finishCalls(file: GeneratedFile, { base, extension }: StepLayout): GeneratedFile {
  if (!file.content.includes(CALL_NOTE)) return file;
  const from = (name: string) => posix.relative(posix.dirname(file.path), base + name) + extension;
  const content = file.content.replace(/^ *const after\w+ = await runSteps\(.*$/gm, (line) => line.replace(/'(\w+)': /g, '$1: '));
  const imports = parseImports(content);
  const names = new Set(imports.flatMap((declaration) => declaration.names));
  const added = [
    `import steps from '${from('steps.config')}';`,
    `import { runSteps, type StepResults } from '${from('step-values')}';`,
    ...(content.includes('return toResponse(after') && !names.has('toResponse') ? [`import { toResponse } from '${from('endpoints/handler')}';`] : []),
  ];
  // Before the first import, not at the top: the first comment of a page names the JSX it is written in.
  const start = Math.min(...imports.map((declaration) => declaration.start));
  return { ...file, content: `${content.slice(0, start)}${added.join('\n')}\n${content.slice(start)}` };
}

/**
 * The calls a generated file makes for steps.config.ts that another text of
 * the file does not: the functions of a position, or the custom routes.
 */
export function callsMissingFrom(text: string, generated: GeneratedFile): string[] {
  const calls = [...generated.content.matchAll(/^ *const after\w+ = await runSteps\((steps\['[^']+'\]\?\.\['[^']+'\]), /gm)].map((match) => match[1] ?? '');
  const times = (code: string, call: string) => code.split(call).length - 1;
  const registered = new Set(routeNamesIn(text));
  const routes = generated.path === 'features/enabled.ts' ? routeNamesIn(generated.content).filter((name) => !registered.has(name)) : [];
  return [...new Set([...calls.filter((call) => times(text, call) < times(generated.content, call)), ...routes])];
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

/** step-values.ts: one interface per set of values, extending the largest earlier one it holds. */
export function renderStepValues(endpoints: readonly StepEndpoint[], { extension }: StepLayout): string {
  const interfaces: string[] = [];
  const paths = endpoints.map((endpoint) => {
    const sets: Array<{ name: string; values: readonly StepValue[] }> = [{ name: 'NoValues', values: [] }];
    const rows = endpoint.positions.map((position) => {
      const held = sets
        .filter(({ values }) => values.every((value) => position.values.includes(value)))
        .reduce((largest, set) => (set.values.length > largest.values.length ? set : largest));
      const added = position.values.filter((value) => !held.values.includes(value));
      let { name } = held;
      if (added.length > 0) {
        name = `${pascalCase(endpoint.id)}After${pascalCase(position.id)}`;
        const fields = added.map((value) => `  /** ${value.meaning} */\n  ${value.name}: ${value.type};`).join('\n');
        interfaces.push(
          `/** \`${endpoint.path}\` の \`${position.id}\` の後で使える値。 */\nexport interface ${name}${held.name === 'NoValues' ? '' : ` extends ${held.name}`} {\n${fields}\n}\n`,
        );
        sets.push({ name, values: position.values });
      }
      const both = position.places.length > 1 ? '（画面の表示とフォームの送信の両方で動く）' : '';
      return `    /** ${position.label}${both} */\n    '${position.id}'?: Insert<${name}>;`;
    });
    return `  '${endpoint.path}'?: {\n${rows.join('\n')}\n  };`;
  });
  return `import type { EndpointResponse } from './endpoints/response${extension}';
import type { ProviderRequest } from './http${extension}';

/**
 * 差し込んだ関数が返した値。同じリクエストで後に動く関数が、\`results\` として受け取る。
 *
 * 関数が返したオブジェクトの項目が、名前ごとに入る。同じ名前は、後から返した値になる。
 * 項目の型は unknown である。型を付けるには、steps.config.ts に次のように書く。
 *
 *   declare module './step-values${extension}' {
 *     interface StepResults { tenant?: string }
 *   }
 */
export interface StepResults {
  /** 応答の印なので、値の名前には使えない。 */
  status?: never;
  [name: string]: unknown;
}

/** 使える値がない位置で受け取る値。 */
export type NoValues = Readonly<Record<never, never>>;
/** 差し込む関数が受け取る引数。 */
export type StepInput<Values> = Values & { readonly results: Readonly<StepResults> };
type Returned<Value> = Value | undefined | void | Promise<Value | undefined | void>;

/** 差し込む関数。返した値は、同じリクエストで後に動く関数が \`results\` として受け取る。応答は返せない。 */
export type StepFunction<Values> = (input: StepInput<Values>) => Returned<StepResults>;

/**
 * 応答を返せる関数。
 *
 * \`canRespond\` が true のとき、\`run\` が \`status\` を持つオブジェクトを返すと、それを応答として返し、リクエストの処理はそこで終わる。
 * \`status\` を持たないオブジェクトは、後の関数に渡す値になる。何も返さなければ次へ進む。
 */
export interface RespondingStep<Values> {
  run: (input: StepInput<Values>) => Returned<EndpointResponse | StepResults>;
  canRespond: true;
}

type Insert<Values> = readonly (StepFunction<Values> | RespondingStep<Values>)[];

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

/**
 * 1 つの位置の関数を順に動かし、応答を返した関数があれば、その応答を返す。生成したコードが呼ぶ。
 *
 * 関数が返した値は \`results\` に入れ、後の関数に渡す。
 *
 * @throws \`canRespond\` のない関数が \`status\` を持つオブジェクトを返したとき。応答のつもりで返した値を見過ごすと、断るはずのリクエストが先へ進むためである。
 */
export async function runSteps<Values extends object>(
  functions: Insert<Values> | undefined,
  values: Values,
  results: StepResults,
): Promise<EndpointResponse | undefined> {
  for (const entry of functions ?? []) {
    const { run, canRespond } = typeof entry === 'function' ? { run: entry, canRespond: false } : entry;
    const returned = await run({ ...values, results });
    if (returned === undefined || returned === null) continue;
    if (typeof returned !== 'object') throw new Error('steps.config.ts: a function must return an object or nothing');
    if (!isResponse(returned)) Object.assign(results, returned);
    else if (canRespond) return returned;
    else throw new Error('steps.config.ts: a function that returns a response needs canRespond: true');
  }
  return undefined;
}

function isResponse(returned: EndpointResponse | StepResults): returned is EndpointResponse {
  return returned.status !== undefined;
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
