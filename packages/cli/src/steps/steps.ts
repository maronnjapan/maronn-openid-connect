/**
 * What `generate` writes for steps.config.ts: the types of the values each
 * position gives (step-values.ts), the first steps.config.ts, the calls in the
 * pipelines, and the routes. The CLI holds no code of the user: the generated
 * code imports steps.config.ts, which imports theirs.
 */
import { posix } from 'node:path';
import type { StepMeta } from '../extract/meta.js';
import { identifiersIn, parseImports } from '../extract/source.js';
import { withContent, type GeneratedFile } from '../generated-file.js';
import type { ConfiguredRoute } from './config.js';
import { FUNCTION_LINE, isBlank, isStep, linesOf, stepsOf, type Piece, type StepPiece } from './pieces.js';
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
  step: StepPiece;
  /** The call goes before this piece of the step; its number of pieces for the end of it. */
  at: number;
}

export interface StepEndpoint {
  id: string;
  path: string;
  order: number;
  positions: readonly StepPosition[];
}

/** A call insertCalls() makes, with the expression of its functions. */
const CALLS = /\bawait runSteps\((steps\['[^']+'\]\?\.\['[^']+'\]), /gm;

const pascalCase = (id: string): string => id.replace(/(^|-)(\w)/g, (_match, _dash, letter: string) => letter.toUpperCase());

/**
 * The variables a step gives a value, at its own indentation: a declaration
 * (also of a pattern), or an assignment to an earlier `let`. The
 * `const <name> = undefined;` a removed feature leaves gives none.
 */
export function variablesGivenBy({ indent, pieces }: Pick<StepPiece, 'indent' | 'pieces'>): string[] {
  const names: string[] = [];
  for (const line of pieces) {
    if (isStep(line) || !line.startsWith(indent) || /^\s/.test(line.slice(indent.length))) continue;
    const code = line.slice(indent.length);
    const pattern = /^(?:const|let) \{ ([^}]*) \} =/.exec(code);
    const single = /^(?:(?:const|let) )?([\w$]+)(?:: [^=]+)? (?:\?\?)?=(?!=)\s*(.*)$/.exec(code);
    if (pattern) names.push(...(pattern[1] ?? '').split(',').map((name) => (name.split(':').at(-1) ?? '').trim()).filter((name) => name !== ''));
    else if (single && single[2] !== 'undefined;') names.push(single[1] ?? '');
  }
  return names;
}

/** Whether a piece is a line that starts at the indentation of the step. */
function isAtIndent(piece: Piece | undefined, indent: string): boolean {
  return typeof piece === 'string' && piece.trim() !== '' && piece.length - piece.trimStart().length === indent.length;
}

/** Where a call goes to run after the lines before `end`: past the empty lines there. */
function endOfLines(pieces: readonly Piece[], end: number): number {
  let at = end;
  while (at > 0 && isBlank(pieces[at - 1])) at -= 1;
  return at;
}

/** The first line of the last statement of a step before `end`. */
function lastStatementOf({ pieces, indent }: StepPiece, end: number): number {
  let start = end - 1;
  while (start > 0 && !(isAtIndent(pieces[start], indent) && /^\s*[\w$/]/.test(pieces[start] as string))) start -= 1;
  return start;
}

/**
 * Where the functions placed after a step are called: at its end. There are
 * two exceptions. A statement at the end that runs another step and reads
 * nothing this one gives (on /consent, the `if` that answers a denial, after
 * the check of the CSRF token) comes after the call, or the functions would
 * not run on that way. And where the step ends in a return of its own, nothing after it
 * runs, so the call goes before the paragraph of that return; undefined when
 * the step itself is what is returned.
 */
function placeAfter(step: StepPiece): number | undefined {
  const { pieces, indent } = step;
  let end = pieces.length;
  let start = lastStatementOf(step, end);
  while (start > 0 && pieces.slice(start, end).some(isStep)) {
    const read = identifiersIn(linesOf(pieces.slice(start, end)).join('\n'));
    if (variablesGivenBy({ indent, pieces: pieces.slice(0, start) }).some((name) => read.has(name))) break;
    end = endOfLines(pieces, start);
    start = lastStatementOf(step, end);
  }
  if (!/^\s*return\b/.test(isStep(pieces[start]) ? '' : (pieces[start] as string))) return end;
  for (let index = start; index > 0; index -= 1) {
    if (isAtIndent(pieces[index], indent) && isBlank(pieces[index - 1])) return endOfLines(pieces, index);
  }
  return undefined;
}

/** A step where a pipeline runs it. */
interface StepRun {
  step: StepPiece;
  /** The line of the function that runs it, among the pieces of the file. */
  start: number;
  /** The steps that are over when it is: those before it in its function, and itself. Those it is in have given nothing yet. */
  over: readonly StepPiece[];
}

/** Every step a file runs, in the order of the code. */
function runsOf(pieces: readonly Piece[]): StepRun[] {
  const runs: StepRun[] = [];
  const visit = (list: readonly Piece[], start: number, above: readonly StepPiece[]) => {
    let before = [...above];
    let from = start;
    for (const [index, piece] of list.entries()) {
      if (isStep(piece)) {
        const visible = before.filter((other) => piece.indent.startsWith(other.indent));
        runs.push({ step: piece, start: from, over: [...visible, piece] });
        visit(piece.pieces, from, visible);
        before.push(piece);
      } else if (FUNCTION_LINE.test(piece)) {
        before = [];
        from = index;
      }
    }
  };
  visit(pieces, 0, []);
  return runs;
}

/**
 * The positions of an endpoint in the order its steps run, with the values of
 * each. pieces: the file of its steps without those this generation leaves
 * out and in its order, before the bindings nothing reads are dropped, so a
 * value only a function of the user reads is still there.
 */
export function positionsOf(pieces: readonly Piece[], steps: readonly StepMeta[], values: readonly StepValue[]): StepPosition[] {
  const positions = new Map<string, StepPosition>();
  const orders = new Map<number, string[]>();
  for (const { step: piece, start, over } of runsOf(pieces)) {
    const step = steps.find((candidate) => candidate.id === piece.id);
    // Nothing runs after a step that answers the request.
    if (step === undefined || step.kind === 'respond') continue;
    const at = placeAfter(piece);
    if (at === undefined) continue;
    const given = new Set(over.flatMap(variablesGivenBy));
    const available = values.filter((value) => given.has(value.read.split('.')[0] ?? ''));
    const same = positions.get(piece.id);
    positions.set(piece.id, {
      id: piece.id,
      label: step.label,
      values: same === undefined ? available : same.values.filter((value) => available.includes(value)),
      places: [...(same?.places ?? []), { step: piece, at }],
    });
    orders.set(start, [...(orders.get(start) ?? []), piece.id]);
  }
  return idsInOrder([...orders.values()]).map((id) => positions.get(id) as StepPosition);
}

/**
 * The ids of all the lists, each once, in an order that keeps the order of
 * every list: a step that both the GET and the POST of a screen run stands
 * after the steps before it in either. Where two lists disagree, the first
 * one is kept.
 */
function idsInOrder(lists: readonly string[][]): string[] {
  const left = lists.map((list) => [...new Set(list)]);
  const ids: string[] = [];
  while (left.some((list) => list.length > 0)) {
    const heads = left.flatMap((list) => list.slice(0, 1));
    const next = heads.find((id) => left.every((list) => list.indexOf(id) < 1)) ?? (heads[0] as string);
    ids.push(next);
    for (const list of left) if (list.includes(next)) list.splice(list.indexOf(next), 1);
  }
  return ids;
}

/** The expression that names the functions of a position, in the generated code. */
export function functionsAt(path: string, id: string): string {
  return `steps['${path}']?.['${id}']`;
}

/**
 * How the function that runs the steps returns the response of a function
 * of the user: the pipeline of an endpoint returns it as it is, that of a
 * screen as an outcome its page answers with, and a page as what it sends.
 */
export type ReturnForm = 'response' | 'outcome' | 'page';

const RETURNED: Readonly<Record<ReturnForm, (name: string) => string>> = {
  response: (name) => name,
  outcome: (name) => `{ kind: 'response', response: ${name} }`,
  page: (name) => `toResponse(${name})`,
};

/** The pieces of the file with a call of the functions after each filled position. */
export function insertCalls(
  pieces: readonly Piece[],
  { path, positions }: Pick<StepEndpoint, 'path' | 'positions'>,
  returns: ReturnForm,
  isFilled: (id: string) => boolean,
): Piece[] {
  const calls = new Map<StepPiece, { at: number; lines: string[] }>();
  for (const { id, values, places } of positions.filter((position) => isFilled(position.id))) {
    // The keys are quoted until finishCalls(): a bare key would look like a
    // read of the variable of the same name to dropUnusedBindings().
    const input = values.map(({ name, read }) => (name === read ? name : `'${name}': ${read}`)).join(', ');
    const answer = `after${pascalCase(id)}`;
    const call = [
      `const ${answer} = await runSteps(${functionsAt(path, id)}, ${input === '' ? '{}' : `{ ${input} }`}, results);`,
      `if (${answer}) return ${RETURNED[returns](answer)};`,
    ];
    for (const { step, at } of places) calls.set(step, { at, lines: ['', ...call.map((text) => step.indent + text)] });
  }
  const withCallsOf = (step: StepPiece): StepPiece => {
    const own = step.pieces.map((piece) => (isStep(piece) ? withCallsOf(piece) : piece));
    const call = calls.get(step);
    return { ...step, pieces: call === undefined ? own : [...own.slice(0, call.at), ...call.lines, ...own.slice(call.at)] };
  };
  const written: Piece[] = [];
  // Where the body of the function starts: what the functions of a request return is kept in the function that runs their steps.
  let body = 0;
  let isDeclared = false;
  for (const piece of pieces) {
    if (!isStep(piece)) {
      written.push(piece);
      if (FUNCTION_LINE.test(piece)) {
        body = -1;
        isDeclared = false;
      }
      if (body === -1 && piece.endsWith('{')) body = written.length;
      continue;
    }
    if (!isDeclared && stepsOf([piece]).some((step) => calls.has(step))) {
      written.splice(body, 0, '  const results: StepResults = {};');
      isDeclared = true;
    }
    written.push(withCallsOf(piece));
  }
  return written;
}

/** A generated file with its calls finished: plain keys, and the imports they need. */
export function finishCalls(file: GeneratedFile, { base, extension }: StepLayout): GeneratedFile {
  if (!file.content.includes('await runSteps(')) return file;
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
  return withContent(file, 'cli:steps/steps.ts#finishCalls', `${content.slice(0, start)}${added.join('\n')}\n${content.slice(start)}`);
}

/**
 * The calls a generated file makes for steps.config.ts that another text of
 * the file does not: the functions of a position, or the custom routes.
 */
export function callsMissingFrom(text: string, generated: GeneratedFile): string[] {
  const calls = [...generated.content.matchAll(CALLS)].map((match) => match[1] ?? '');
  const times = (code: string, call: string) => code.split(/\brunSteps\(\s*/).slice(1).filter((rest) => rest.startsWith(call)).length;
  const registered = new Set(routeNamesIn(text));
  const routes = generated.path === 'features/enabled.ts' ? routeNamesIn(generated.content).filter((name) => !registered.has(name)) : [];
  return [...new Set([...calls.filter((call) => times(text, call) < times(generated.content, call)), ...routes])];
}

/** The code of a file that sends the response of a function: a page that gets it from its pipeline, and what a page of Next.js goes on to. */
const ANSWERS = /^.*(?:\.kind === 'response'|\bredirectTo !== undefined|\bredirectTo: screen\.redirectTo\b|= routeHandlers\(\w+AnswerRoute\)).*$/gm;

/** What such code names, however it is written: with other quotes, in a switch, with another condition. */
const ANSWERING = [/(["'])response\1/g, /\bredirectTo\b/g, /\(\w+AnswerRoute\b/g];

/** The function that shows a screen on GET. Only its functions answer on what a page of Next.js goes on to. */
const SHOWING = /\bfunction prepare(?:Login|Consent)\([\s\S]*?\n\}/g;

/**
 * The lines of a generated file that send the response of a function of a
 * screen, when another text of the file cannot send it. files: every file of
 * the generation, which tell the screens that have functions.
 */
export function answersMissingFrom(text: string, generated: GeneratedFile, files: readonly GeneratedFile[]): string[] {
  const directoriesOf = (codeOf: (content: string) => string) =>
    files.filter(({ content }) => codeOf(content).search(CALLS) !== -1).map(({ path }) => posix.dirname(path));
  const isPageOfNextjs = /^_oidc-provider\/(?:nextjs\.ts|pages\/react-page\.tsx)$/.test(generated.path);
  const screen = /^(?:.*\/)?(\w+)\/answer\/route\.ts$/.exec(generated.path)?.[1];
  const isNeeded =
    directoriesOf((content) => content).includes(posix.dirname(generated.path)) ||
    directoriesOf((content) => (content.match(SHOWING) ?? []).join('\n')).some((dir) => isPageOfNextjs || dir.endsWith(`/endpoints/${screen}`));
  if (!isNeeded) return [];
  const lines = (generated.content.match(ANSWERS) ?? []).map((line) => line.trim());
  const times = (code: string, name: RegExp) => code.match(name)?.length ?? 0;
  if (ANSWERING.every((name) => times(text, name) >= times(lines.join('\n'), name))) return [];
  const missing = lines.filter((line) => !text.includes(line));
  return missing.length > 0 ? missing : lines;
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
      const both = position.places.length > 1 ? '（GET と POST の両方で動く）' : '';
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
type Returned<Value> = Value | null | undefined | void | Promise<Value | null | undefined | void>;
/** StepResults の項目のうち、名前が決まっているもの。 */
type Named = { [Name in keyof StepResults as string extends Name ? never : Name]: StepResults[Name] };
/** 後の関数に渡す値。interface で型を付けたオブジェクトも返せる。Promise、関数、配列は値にならない。 */
type Passed = StepResults | (object & Named & { then?: never; call?: never; length?: never });

/** 差し込む関数。返した値は、同じリクエストで後に動く関数が \`results\` として受け取る。応答は返せない。 */
export type StepFunction<Values> = (input: StepInput<Values>) => Returned<Passed>;

/**
 * 応答を返せる関数。
 *
 * \`canRespond\` が true のとき、\`run\` が \`status\` を持つオブジェクトを返すと、それを応答として返し、リクエストの処理はそこで終わる。
 * \`status\` を持たないオブジェクトは、後の関数に渡す値になる。何も返さなければ次へ進む。
 */
export interface RespondingStep<Values> {
  run: (input: StepInput<Values>) => Returned<EndpointResponse | Passed>;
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
    const canRespond = typeof entry !== 'function' && entry.canRespond;
    const returned = await (typeof entry === 'function' ? entry({ ...values, results }) : entry.run({ ...values, results }));
    if (returned === undefined || returned === null) continue;
    if (typeof returned !== 'object') throw new Error('steps.config.ts: a function must return an object or nothing');
    if (!('status' in returned)) Object.assign(results, returned);
    else if (!canRespond) throw new Error('steps.config.ts: a function that returns a response needs canRespond: true');
    else return checkedResponse(returned as EndpointResponse);
  }
  return undefined;
}

/**
 * 関数が返した応答を、送れる形かを確かめて返す。
 *
 * \`text\` は文字列にそろえる。Hono の \`html\` が返す HTML は、文字列ではなく String オブジェクトである。
 *
 * @throws \`status\` が 200 から 599 の整数でないとき。\`Response.json()\` などで作った Fetch API の \`Response\` のとき（ヘッダーと本文を読めない）。
 */
export function checkedResponse(response: EndpointResponse): EndpointResponse {
  const { status, text } = response;
  const isText = typeof text === 'string' || (text as unknown) instanceof String;
  if (Number.isInteger(status) && status >= 200 && status <= 599 && (text === undefined || isText)) {
    return isText ? { ...response, text: String(text) } : response;
  }
  throw new Error('steps.config.ts: a response is { status, headers, body }, with a number from 200 to 599 as its status');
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

/** addRoutes() as the files it writes and changes name it. */
const ADD_ROUTES = 'cli:steps/steps.ts#addRoutes';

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
  const module = withContent({ path: `${base}custom-routes.ts`, content: '' }, ADD_ROUTES, `import { toResponse, type EndpointInput, type ProviderResponse, type ProviderRoute } from './endpoints/handler${extension}';
import { checkedResponse } from './step-values${extension}';
import steps from './steps.config${extension}';

/** steps.config.ts のルートの関数を呼び、その応答を返す。 */
async function answer(path: string, { request }: EndpointInput): Promise<ProviderResponse> {
  const route = steps.routes?.find((candidate) => candidate.path === path);
  if (route === undefined) throw new Error(\`steps.config.ts has no route \${path}\`);
  return toResponse(checkedResponse(await route.run(request)));
}

${definitions.join('\n')}`);
  if (nextjs) {
    const pages = routes.map(({ path, methods }, index): GeneratedFile => {
      const file = `${path.slice(1)}/route.ts`;
      const to = (target: string) => posix.relative(posix.dirname(file), base + target);
      return withContent({ path: file, content: '' }, ADD_ROUTES, `import { ${names[index]} } from '${to('custom-routes')}';
import { routeHandlers } from '${to('nextjs')}';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const { ${methods.join(', ')} } = routeHandlers(${names[index]});
`);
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
    return withContent(file, ADD_ROUTES, content);
  });
  return [...registered, module];
}
