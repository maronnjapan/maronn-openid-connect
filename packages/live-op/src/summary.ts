/**
 * The summary of a value of the OP (api.ts ValueSummary): what the map
 * shows of what a statement came to. A value is read, never changed: only
 * its own enumerable members are read, a member whose reading throws reads
 * as that, and nothing is awaited. What is kept is bounded (a few levels,
 * a few members, the start of a long string), so the values of a request
 * stay a small part of what the OP keeps of it.
 */
import type { ValueSummary } from './api.js';

/** The most characters of a string kept. */
const STRING_LIMIT = 160;

/** The most members of an object and items of an array kept, at the top and below it. */
const TOP_LIMIT = 16;
const NESTED_LIMIT = 6;

/** The levels kept: a value, its members, and theirs. */
const DEPTH_LIMIT = 3;

/** The most parts (see summarize) one value keeps. */
const PARTS_LIMIT = 80;

/** What is left to keep of one value, and the objects it is being read inside of. */
interface Budget {
  parts: number;
  inside: Set<object>;
}

/**
 * The class of an object when it is not a plain one, as the source names
 * it: without the number the bundle adds to a name two modules both use
 * (`TokenError$1`), and for an error that names itself, by that name.
 */
function className(value: object): string | undefined {
  const prototype = Object.getPrototypeOf(value) as { constructor?: { name?: unknown } } | null;
  if (prototype === null || prototype === Object.prototype) return undefined;
  const own = value instanceof Error && typeof value.name === 'string' && value.name !== '' && value.name !== 'Error' ? value.name : undefined;
  const name = own ?? prototype.constructor?.name;
  return typeof name === 'string' && name !== '' && name !== 'Object' ? name.replace(/\$\d+$/, '') : undefined;
}

/** A string, cut past the limit. */
function stringOf(text: string): ValueSummary {
  return text.length <= STRING_LIMIT ? text : { is: 'string', text: text.slice(0, STRING_LIMIT), length: text.length };
}

/** The members of an object that is not read by its own members: what it is known by. */
function knownMembers(value: object): Array<[string, unknown]> | undefined {
  if (typeof Response !== 'undefined' && value instanceof Response) return [['status', value.status], ['headers', value.headers]];
  if (typeof Request !== 'undefined' && value instanceof Request) return [['method', value.method], ['url', value.url]];
  if (typeof Headers !== 'undefined' && value instanceof Headers) return [...value.entries()];
  if (typeof URLSearchParams !== 'undefined' && value instanceof URLSearchParams) return [...value.entries()];
  if (value instanceof Map) return [...value.entries()].map(([key, item]) => [typeof key === 'string' ? key : String(key), item]);
  if (value instanceof Error) {
    const own = Object.keys(value).filter((key) => key !== 'stack' && key !== 'message' && key !== 'name');
    const cause = 'cause' in value && value.cause !== undefined && !own.includes('cause') ? [['cause', value.cause] as [string, unknown]] : [];
    return [['message', value.message], ...own.map((key): [string, unknown] => [key, (value as unknown as Record<string, unknown>)[key]]), ...cause];
  }
  return undefined;
}

/** What is neither a plain value, an array nor an object read by its members, in words; undefined for those. */
function inWords(value: unknown): string | undefined {
  if (typeof value === 'function') return `ƒ ${value.name === '' ? '' : value.name}()`;
  if (typeof value === 'symbol') return value.toString();
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value === 'number' && !Number.isFinite(value)) return String(value);
  if (typeof value !== 'object' || value === null) return undefined;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? 'Date(invalid)' : `Date(${value.toISOString()})`;
  if (value instanceof RegExp) return value.toString();
  if (value instanceof Promise) return 'Promise';
  if (typeof URL !== 'undefined' && value instanceof URL) return `URL(${value.href})`;
  if (value instanceof ArrayBuffer) return `ArrayBuffer(${value.byteLength})`;
  if (ArrayBuffer.isView(value)) return `${className(value) ?? 'bytes'}(${value.byteLength})`;
  if (typeof CryptoKey !== 'undefined' && value instanceof CryptoKey) return `CryptoKey(${value.type}, ${value.algorithm.name})`;
  if (value instanceof WeakMap || value instanceof WeakSet) return className(value) ?? 'object';
  return undefined;
}

/** The summary of a value at a depth, taking what it keeps from the budget. */
function summaryAt(value: unknown, depth: number, budget: Budget): ValueSummary {
  budget.parts -= 1;
  if (value === null || typeof value === 'boolean') return value;
  if (value === undefined) return { is: 'undefined' };
  if (typeof value === 'string') return stringOf(value);
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const words = inWords(value);
  if (words !== undefined) return { is: 'other', text: words };
  const object = value as object;
  if (budget.inside.has(object)) return { is: 'other', text: '(itself)' };
  const limit = depth === 0 ? TOP_LIMIT : NESTED_LIMIT;
  const list = Array.isArray(object) ? object : object instanceof Set ? [...object] : undefined;
  const name = className(object);
  if (depth >= DEPTH_LIMIT || budget.parts <= 0) return { is: 'other', text: list !== undefined ? `${name !== undefined && name !== 'Array' ? `${name} ` : ''}[…]` : `${name === undefined ? '' : `${name} `}{…}` };
  budget.inside.add(object);
  try {
    if (list !== undefined) {
      const items: ValueSummary[] = [];
      for (const item of list.slice(0, limit)) {
        if (budget.parts <= 0) break;
        items.push(summaryAt(item, depth + 1, budget));
      }
      return { is: 'array', items, length: list.length };
    }
    let members: Array<[string, unknown]>;
    // Read by its own members unless it is known by others (a Response by its status).
    let read = false;
    try {
      const known = knownMembers(object);
      read = known === undefined;
      members = known ?? Object.keys(object).map((key): [string, unknown] => [key, undefined]);
    } catch {
      return { is: 'other', text: `${name === undefined ? '' : `${name} `}{…}` };
    }
    const entries: Array<[string, ValueSummary]> = [];
    for (const [key, known] of members.slice(0, limit)) {
      if (budget.parts <= 0) break;
      let member: unknown = known;
      if (read) {
        try {
          member = (object as Record<string, unknown>)[key];
        } catch {
          entries.push([key, { is: 'other', text: '(throws when read)' }]);
          continue;
        }
      }
      entries.push([key, summaryAt(member, depth + 1, budget)]);
    }
    const more = members.length - entries.length;
    return { is: 'object', ...(name === undefined ? {} : { name }), entries, ...(more > 0 ? { more } : {}) };
  } finally {
    budget.inside.delete(object);
  }
}

/**
 * The summary of a value, and how many parts it keeps: one for the value,
 * and one for each item and member kept below it.
 */
export function summarize(value: unknown): { summary: ValueSummary; parts: number } {
  const budget: Budget = { parts: PARTS_LIMIT, inside: new Set() };
  const summary = summaryAt(value, 0, budget);
  return { summary, parts: PARTS_LIMIT - budget.parts };
}
