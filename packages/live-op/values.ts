/**
 * The Vite plugin that makes the bundled OP note what its statements come
 * to: the value a declaration or an assignment gives its name, the value a
 * `return` hands back, the error a `throw` throws. The counters of Istanbul
 * (istanbul.ts) say which statements a request ran and in which order; with
 * the values beside them, the map says what each of them came to for that
 * request (`grantType` is `"authorization_code"`), not only that it ran.
 *
 * It runs on the code Istanbul instrumented, after it, so the places of the
 * counters (the statementMap Istanbul embeds) are not moved by what it adds.
 * Istanbul puts the counter of a statement right before it, and the counter
 * of a declared value right before that value, in a sequence:
 *
 *     const grantType = (cov_1().s[6]++, validateTokenGrantType(params));
 *     cov_1().s[7]++;
 *     return grantType;
 *
 * and the plugin wraps the expression that comes right after such a counter:
 *
 *     const grantType = (cov_1().s[6]++, __liveOpValues.of(__liveOpValues.at(), (validateTokenGrantType(params)), 0));
 *     cov_1().s[7]++;
 *     return __liveOpValues.of(__liveOpValues.at(), (grantType), 1);
 *
 * `at()` runs first, before anything of the expression: the event noted
 * last is then the statement's own counter, and the recorder (src/recorder.ts)
 * keeps the value beside that event once the expression is evaluated. `of`
 * hands the value back as it is, so the code runs as it did. A statement
 * whose expression throws notes nothing.
 *
 * - Only an expression right after its counter is wrapped: a declaration
 *   with no value, a statement Istanbul left alone, are not.
 * - A function or a class given a name by its declaration is not wrapped:
 *   the wrapper would take the name the declaration gives it.
 */
import MagicString from 'magic-string';
import { parseAst, type Plugin } from 'vite';
import { counted as countedPath, repositoryPath, type IstanbulOptions } from './istanbul.js';

/** The global the hooks are kept on: made by whichever runs first, a module of the OP or the recorder, which puts its own `at` and `of` on it. */
export const VALUES_KEY = '__LIVE_OP_VALUES__';

/** What a value noted is: what a declaration or an assignment gave its name, what a `return` handed back, what a `throw` threw. */
export const VALUE_KINDS = { given: 0, returned: 1, thrown: 2 } as const;

/** The name the modules reach the hooks by. */
const LOCAL = '__liveOpValues';

/** A node of the syntax tree, as much of it as the plugin reads. */
interface Node {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}

/** Whether a value is a node of the syntax tree. */
function isNode(value: unknown): value is Node {
  return typeof value === 'object' && value !== null && typeof (value as { type?: unknown }).type === 'string';
}

/** A child of a node that is a node. */
function child(node: Node, key: string): Node | undefined {
  const value = node[key];
  return isNode(value) ? value : undefined;
}

/** Whether an expression is a statement counter of Istanbul: `cov_1().s[5]++`. */
function isCounter(node: Node | undefined): boolean {
  if (node?.type !== 'UpdateExpression' || node.operator !== '++') return false;
  const counter = child(node, 'argument');
  const statements = counter?.type === 'MemberExpression' && counter.computed === true ? child(counter, 'object') : undefined;
  const coverage = statements?.type === 'MemberExpression' && statements.computed !== true ? child(statements, 'object') : undefined;
  const name = statements === undefined ? undefined : child(statements, 'property');
  const callee = coverage?.type === 'CallExpression' ? child(coverage, 'callee') : undefined;
  return name?.type === 'Identifier' && name.name === 's' && callee?.type === 'Identifier' && typeof callee.name === 'string' && callee.name.startsWith('cov_');
}

/** Whether an expression is a function or a class: what takes its name from the declaration it is the value of. */
function takesName(node: Node): boolean {
  return node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression' || node.type === 'ClassExpression';
}

/** An expression to wrap, and what its value is (VALUE_KINDS). */
interface Noted {
  expression: Node;
  kind: number;
}

/** The value of a declared name, when Istanbul counted it: the last of the sequence its counter starts. */
function declared(declarator: Node): Noted | undefined {
  const init = child(declarator, 'init');
  const expressions = init?.type === 'SequenceExpression' && Array.isArray(init.expressions) ? (init.expressions as Node[]) : [];
  const value = expressions[expressions.length - 1];
  return expressions.length === 2 && isCounter(expressions[0]) && value !== undefined && !takesName(value) ? { expression: value, kind: VALUE_KINDS.given } : undefined;
}

/** The expression of a statement that comes right after its counter, when its value is noted; undefined for any other statement. */
function counted(statement: Node): Noted | undefined {
  if (statement.type === 'ReturnStatement' || statement.type === 'ThrowStatement') {
    const argument = child(statement, 'argument');
    return argument === undefined ? undefined : { expression: argument, kind: statement.type === 'ReturnStatement' ? VALUE_KINDS.returned : VALUE_KINDS.thrown };
  }
  if (statement.type === 'ExpressionStatement') {
    const assignment = child(statement, 'expression');
    const right = assignment?.type === 'AssignmentExpression' && assignment.operator === '=' ? child(assignment, 'right') : undefined;
    return right === undefined || takesName(right) ? undefined : { expression: right, kind: VALUE_KINDS.given };
  }
  return undefined;
}

/** What a list of statements holds that is wrapped: the statements right after their counter. */
function* notedIn(list: readonly unknown[]): Generator<Noted> {
  for (let index = 1; index < list.length; index += 1) {
    const before = list[index - 1];
    const statement = list[index];
    if (!isNode(before) || !isNode(statement) || before.type !== 'ExpressionStatement' || !isCounter(child(before, 'expression'))) continue;
    const found = counted(statement);
    if (found !== undefined) yield found;
  }
}

/** Everything a syntax tree holds that is wrapped. */
function* notedOf(node: Node): Generator<Noted> {
  if (node.type === 'VariableDeclarator') {
    const found = declared(node);
    if (found !== undefined) yield found;
  }
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) {
      yield* notedIn(value);
      for (const item of value) if (isNode(item)) yield* notedOf(item);
    } else if (isNode(value)) yield* notedOf(value);
  }
}

/**
 * The code of a module Istanbul instrumented, with the values of its
 * statements noted (see the module comment), and the map from the code it
 * was given; undefined for a module with no such statement.
 */
export function noteValues(code: string): { code: string; map: ReturnType<MagicString['generateMap']> } | undefined {
  const edited = new MagicString(code);
  let found = false;
  for (const { expression, kind } of notedOf(parseAst(code) as unknown as Node)) {
    found = true;
    // Parentheses of its own: the expression may be a sequence, whose commas would read as arguments.
    edited.appendLeft(expression.start, `${LOCAL}.of(${LOCAL}.at(), (`);
    edited.appendRight(expression.end, `), ${kind})`);
  }
  if (!found) return undefined;
  // On one line with what the module starts with, so no line of it moves.
  edited.prepend(`const ${LOCAL} = (globalThis[${JSON.stringify(VALUES_KEY)}] ??= { at() { return -1; }, of(at, value) { return value; } }); `);
  return { code: edited.toString(), map: edited.generateMap({ hires: true }) };
}

/** The plugin (see the module comment): listed after the istanbul plugin, it runs on what that one instrumented. */
export function values(options: IstanbulOptions): Plugin {
  return {
    name: 'live-op:values',
    enforce: 'post',
    transform(code, id) {
      const path = repositoryPath(options.repository, id);
      if (path === undefined || !countedPath(path, options.roots)) return null;
      return noteValues(code) ?? null;
    },
  };
}
