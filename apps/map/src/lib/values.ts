/**
 * What a statement of a request came to, in words the flow view shows: the
 * values the live OP noted while it answered the request (packages/live-op
 * values.ts), read onto the nodes of each frame (map-analysis traced.ts
 * valuesOf). A box of the flowchart says its value on one line
 * (`grantType = "authorization_code"`), and the scene says it in full, a
 * member a line. Nothing here touches the DOM.
 */
import type { NodeValue, ValueSummary } from '@maronn-openid-connect/map-analysis/traced';
import type { TreeNode } from '../types';

/** The values of the nodes of one call of a frame, by node id. */
export type FrameValues = ReadonlyMap<string, NodeValue>;

/**
 * What a node came to, and the code of the statement that came to it: the
 * node's own, or, for the block of a step, the value the statement of the
 * step in it gave (the call of the step's function), else the last value a
 * statement of the block gave. What a return or a throw inside a block came
 * to is not the block's: the exit it leaves by says it.
 */
export function resultOfNode(node: TreeNode, values: FrameValues | undefined): { came: NodeValue; code: string } | undefined {
  if (values === undefined) return undefined;
  const own = values.get(node.id);
  if (own !== undefined) return { came: own, code: node.code };
  if (node.kind !== 'block') return undefined;
  const gave = (node.branches ?? []).flatMap((branch) => branch.nodes).filter((inner) => values.get(inner.id)?.kind === 'given');
  const holder = gave.find((inner) => inner.step !== undefined && inner.step.id === node.step?.id) ?? gave[gave.length - 1];
  const came = holder === undefined ? undefined : values.get(holder.id);
  return holder === undefined || came === undefined ? undefined : { came, code: holder.code };
}

/** What a node came to (resultOfNode), the value alone. */
export function valueOfNode(node: TreeNode, values: FrameValues | undefined): NodeValue | undefined {
  return resultOfNode(node, values)?.came;
}

/** The name a statement gives its value: `grantType` of `const grantType = …` and of `grantType = …`; undefined for a pattern (`const { a, b } = …`) and for any other code. */
export function givenName(code: string): string | undefined {
  return /^(?:(?:const|let|var)\s+)?([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*=(?!=)/.exec(code.trim())?.[1];
}

/** A value on one line, its arrays and objects written down to `depth` levels (`{…}` below). */
function written(value: ValueSummary, depth: number): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'number') return String(value);
  if (typeof value === 'string') return JSON.stringify(value);
  if (value.is === 'undefined') return 'undefined';
  if (value.is === 'string') return `${JSON.stringify(value.text).slice(0, -1)}…"`;
  if (value.is === 'other') return value.text;
  if (value.is === 'array') {
    if (value.length === 0) return '[]';
    if (depth <= 0) return '[…]';
    const items = value.items.map((item) => written(item, depth - 1));
    return `[${[...items, ...(value.length > value.items.length ? ['…'] : [])].join(', ')}]`;
  }
  const name = value.name === undefined ? '' : `${value.name} `;
  if (value.entries.length === 0 && value.more === undefined) return `${name}{}`;
  if (depth <= 0) return `${name}{…}`;
  const entries = value.entries.map(([key, member]) => `${/^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key)}: ${written(member, depth - 1)}`);
  return `${name}{${[...entries, ...(value.more !== undefined ? ['…'] : [])].join(', ')}}`;
}

/**
 * A value on one line of at most `most` characters: written as deep as
 * fits (`{clientId: "client-1", scopes: […]}` before `{…}`), and cut with
 * an ellipsis when its first level alone is too long.
 */
export function valueText(value: ValueSummary, most = 96): string {
  let text = '';
  for (let depth = 3; depth >= 0; depth -= 1) {
    text = written(value, depth);
    if (text.length <= most) return text;
    // Its first level is what the line is for: cut that rather than fold the whole value.
    if (depth === 1) break;
  }
  return `${text.slice(0, Math.max(1, most - 1))}…`;
}

/** What an error that was thrown says: its class and its message (`TokenError: Authorization code not found`); any other value as it is written. */
export function thrownText(value: ValueSummary, most = 96): string {
  if (typeof value !== 'object' || value === null || value.is !== 'object') return valueText(value, most);
  const message = value.entries.find(([key]) => key === 'message')?.[1];
  const said = typeof message === 'string' ? message : typeof message === 'object' && message !== null && message.is === 'string' ? `${message.text}…` : undefined;
  if (said === undefined) return valueText(value, most);
  const text = `${value.name ?? 'Error'}: ${said}`;
  return text.length <= most ? text : `${text.slice(0, Math.max(1, most - 1))}…`;
}

/**
 * What a node came to, on one line: `grantType = "authorization_code"` for
 * a statement that names its value, the value alone for a pattern and for a
 * return, the class and the message for an error thrown.
 */
export function resultLine(node: Pick<TreeNode, 'code'>, came: NodeValue, most = 96): string {
  if (came.kind === 'thrown') return thrownText(came.value, most);
  const name = came.kind === 'given' ? givenName(node.code) : undefined;
  return name === undefined ? valueText(came.value, most) : `${name} = ${valueText(came.value, Math.max(8, most - name.length - 3))}`;
}

/** What a value is called where the scene shows it: the result of a statement, what a return handed back, what a throw threw. */
export const VALUE_WORDS: Record<NodeValue['kind'], string> = { given: '結果', returned: '返した値', thrown: '投げたエラー' };

/** A member of a value as the scene lists it: its name, its value on one line, and the value itself when it has members of its own to open. */
export interface ValueRow {
  name: string;
  text: string;
  inside?: ValueSummary;
}

/** Whether a value has members to list: an object or an array the OP kept something of. */
function hasMembers(value: ValueSummary): boolean {
  if (typeof value !== 'object' || value === null) return false;
  return (value.is === 'object' && value.entries.length > 0) || (value.is === 'array' && value.items.length > 0);
}

/**
 * The members of a value, a row each, for a scene to list: those of an
 * object, the items of an array by their index; none for a value with no
 * members (its line says it whole). A member that has members of its own
 * carries them (`inside`), so the list opens level by level. `more` counts
 * what the OP did not keep.
 */
export function valueRows(value: ValueSummary, most = 96): { rows: ValueRow[]; more: number } {
  if (typeof value !== 'object' || value === null || (value.is !== 'object' && value.is !== 'array')) return { rows: [], more: 0 };
  const members: Array<[string, ValueSummary]> = value.is === 'object' ? value.entries : value.items.map((item, index): [string, ValueSummary] => [String(index), item]);
  const more = value.is === 'object' ? (value.more ?? 0) : value.length - value.items.length;
  return { rows: members.map(([name, member]) => ({ name, text: valueText(member, most), ...(hasMembers(member) ? { inside: member } : {}) })), more };
}
