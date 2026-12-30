/**
 * Which interface a value stands for: the ways the code gives an object to an
 * interface other than writing `{ find: … }` where that interface is expected.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { implementationsByMember, readFileGraph } from '../graph.js';
import { compile, type Fixture } from './helpers.js';

let fixture: Fixture | undefined;
afterEach(() => {
  fixture?.dispose();
  fixture = undefined;
});

/** The graph of the file a.ts, and the places that implement each member, by the ids of the places. */
function read(source: string) {
  const compiled = compile({ 'a.ts': source });
  fixture = compiled;
  const graph = readFileGraph(compiled.file(), 'lib:a.ts', compiled.resolution());
  const places = implementationsByMember(graph.implementations, [compiled.resolver.handed]);
  return { graph, of: (member: string) => (places.get(`lib:a.ts#${member}`) ?? []).map(({ id }) => id.replace('lib:a.ts#', '')) };
}

describe('the places that implement a member', () => {
  it('should find the methods of a class that implements an interface', () => {
    const { graph, of } = read(`export interface Store { save(value: string): Promise<void>; read?(): string }
export function clean(value: string) { return value; }
export class MemoryStore implements Store {
  private values: string[] = [];
  async save(value: string): Promise<void> {
    this.evict();
    this.values.push(clean(value));
  }
  read = () => clean('');
  private evict(): void {}
  size(): number { return 0; }
}
`);
    expect(of('Store.save')).toEqual(['MemoryStore/Store.save']);
    expect(of('Store.read')).toEqual(['MemoryStore/Store.read']);
    // A method the class calls itself is reached through its own name.
    expect(of('MemoryStore.evict')).toEqual(['MemoryStore/MemoryStore.evict']);
    expect(graph.implementations.find(({ id }) => id === 'lib:a.ts#MemoryStore/Store.save')).toEqual({
      id: 'lib:a.ts#MemoryStore/Store.save',
      members: ['lib:a.ts#Store.save', 'lib:a.ts#MemoryStore.save'],
      file: 'lib:a.ts',
      start: 5,
      end: 8,
      calls: ['lib:a.ts#MemoryStore.evict', 'lib:a.ts#clean'],
    });
    expect(graph.implementations.find(({ id }) => id === 'lib:a.ts#MemoryStore/Store.read')?.calls).toEqual(['lib:a.ts#clean']);
  });

  it('should give an object of two interfaces to the member of each', () => {
    const { of } = read(`export interface Clients { find(id: string): string }
export interface TokenClients { find(id: string): string }
export function createClients(): Clients & TokenClients { return { find: (id) => id }; }
`);
    expect([of('Clients.find'), of('TokenClients.find')]).toEqual([['createClients/Clients.find'], ['createClients/Clients.find']]);
  });

  it('should read the contract of a literal given to a generic function from the constraint of its type parameter', () => {
    const { of } = read(`export interface Feature { readonly discovery?: () => object; readonly session?: { readonly ended?: () => void } }
export function defineFeature<const F extends Feature>(feature: F): F { return feature; }
export function notify(): void {}
export const logout = defineFeature({ discovery: () => ({}), session: { ended: () => { notify(); } } });
`);
    expect([of('Feature.discovery'), of('Feature.ended')]).toEqual([['logout/Feature.discovery'], ['logout/Feature.ended']]);
  });

  it('should give a member the places of the member of the type a value was handed over from, through a bag of values too', () => {
    const { of } = read(`export interface JtiStorage { consume(jti: string): boolean }
export interface JtiStore { consume(jti: string): boolean }
export interface ProofStore { consume(jti: string): boolean }
export interface Stores { jti: JtiStorage }
export function createStores(): Stores { return { jti: { consume: () => true } }; }
export function verify(store: JtiStore): boolean { return store.consume(''); }
export function prove(deps: { jti: ProofStore }): boolean { return deps.jti.consume(''); }
export function run(stores: Stores): boolean { return verify(stores.jti) && prove(stores); }
`);
    const place = ['createStores/JtiStorage.consume'];
    expect([of('JtiStorage.consume'), of('JtiStore.consume'), of('ProofStore.consume')]).toEqual([place, place, place]);
  });

  it('should not give a member the places of a type of the same shape no value passes between', () => {
    const { of } = read(`export interface A { run(): void }
export interface B { run(): void }
export function createA(): A { return { run: () => {} }; }
export function call(b: B): void { b.run(); }
`);
    expect([of('A.run'), of('B.run')]).toEqual([['createA/A.run'], []]);
  });
});

describe('what a definition calls', () => {
  it('should follow a function that is called where it is written', () => {
    const { graph } = read(`export interface Cache { load(uri: string): Promise<string> }
export async function fetchIt(uri: string) { return uri; }
export function createCache(): Cache {
  const refresh = (uri: string) => {
    const attempt = (async () => { return await fetchIt(uri); })();
    return attempt;
  };
  return { load: (uri) => refresh(uri) };
}
`);
    expect(graph.implementations[0]?.calls).toEqual(['lib:a.ts#fetchIt']);
  });

  it('should not take a value whose type names a class of the runtime for a callback', () => {
    const { graph } = read(`export interface Entry { expiresAt: Date; ids?: Array<string>; now?: () => Date }
export function remaining(expiresAt: Date) { return expiresAt.getTime(); }
export function use(value: unknown) { return value; }
export function read(entry: Entry) { use(entry.ids); use(entry.now); return remaining(entry.expiresAt); }
`);
    expect(graph.relations.get('lib:a.ts#read')).toEqual(['lib:a.ts#use', 'lib:a.ts#Entry.now', 'lib:a.ts#remaining']);
  });
});
