import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileGraph, type FileGraph } from '../graph.js';
import { compile, type Fixture } from './helpers.js';

describe('readFileGraph', () => {
  let fixture: Fixture;
  let graph: FileGraph;

  beforeAll(() => {
    fixture = compile({
      'store.ts': `export interface Store {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}
export interface Resolver { find(key: string): Promise<string | null> }
`,
      'a.ts': `import type { Resolver, Store } from './store';
export function recordOf(value: string) { return { value }; }
export function hash(value: string) { return value; }
export function listed(value: string) { return value; }
const encode = (value: string) => hash(value);

export async function persist(store: Store, value: string) {
  await store.set(encode(value), JSON.stringify({ a: 1, ...recordOf(value) }));
}

export function names(values: string[]) { return values.map(listed); }

export function again(count: number): number { return count === 0 ? 0 : again(count - 1); }

export function createStore(): Store {
  const data = new Map<string, string>();
  return {
    async get(key) {
      return data.get(hash(key)) ?? null;
    },
    set: async (key, value) => void data.set(hash(key), value),
  };
}

export function createPair(): Resolver[] {
  return [{ find: async (key) => hash(key) }, { find: async (key) => listed(key) }];
}

export function createResolver(store: Store): Resolver {
  return { find: (key) => store.get(key) };
}

export const constantResolver: Resolver = {
  async find(key) {
    return hash(key);
  },
};
`,
    });
    graph = readFileGraph(fixture.file(), 'lib:a.ts', fixture.resolution());
  });

  afterAll(() => fixture.dispose());

  it('should find a call spread into an object literal and the member called through a typed receiver', () => {
    expect(graph.relations.get('lib:a.ts#persist')).toEqual(['lib:store.ts#Store.set', 'lib:a.ts#hash', 'lib:a.ts#recordOf']);
  });

  it('should find a named function a collection operation runs', () => {
    expect(graph.relations.get('lib:a.ts#names')).toEqual(['lib:a.ts#listed']);
  });

  it('should leave a function out of its own relations', () => {
    expect(graph.relations.get('lib:a.ts#again')).toEqual([]);
  });

  it('should name every place that implements a member by its owner, with its lines and its calls', () => {
    expect(graph.implementations.filter((entry) => entry.function === 'lib:a.ts#createStore')).toEqual([
      { id: 'lib:a.ts#createStore/Store.get', members: ['lib:store.ts#Store.get'], function: 'lib:a.ts#createStore', file: 'lib:a.ts', start: 18, end: 20, calls: ['lib:a.ts#hash'] },
      { id: 'lib:a.ts#createStore/Store.set', members: ['lib:store.ts#Store.set'], function: 'lib:a.ts#createStore', file: 'lib:a.ts', start: 21, end: 21, calls: ['lib:a.ts#hash'] },
    ]);
  });

  it('should number a second implementation of a member in the same owner', () => {
    expect(graph.implementations.filter((entry) => entry.function === 'lib:a.ts#createPair').map((entry) => entry.id)).toEqual(['lib:a.ts#createPair/Resolver.find', 'lib:a.ts#createPair/Resolver.find~2']);
  });

  it('should keep the member an implementation calls', () => {
    expect(graph.implementations.find((entry) => entry.function === 'lib:a.ts#createResolver')?.calls).toEqual(['lib:store.ts#Store.get']);
  });

  it('should find the implementation a constant of the module holds, which no function has', () => {
    expect(graph.implementations.find((entry) => entry.function === undefined)).toEqual({
      id: 'lib:a.ts#constantResolver/Resolver.find',
      members: ['lib:store.ts#Resolver.find'],
      file: 'lib:a.ts',
      start: 34,
      end: 36,
      calls: ['lib:a.ts#hash'],
    });
  });
});
