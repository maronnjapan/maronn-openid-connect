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

/** The graph of the file a.ts (or a.tsx), and the places that implement each member, by the ids of the places. */
function read(source: string, module = 'a.ts') {
  const compiled = compile({ [module]: source });
  fixture = compiled;
  const resolution = compiled.resolution(module);
  const graph = readFileGraph(compiled.file(module), `lib:${module}`, resolution);
  const places = implementationsByMember(graph.implementations, [compiled.resolver.handed]);
  const short = (id: string) => id.replace(`lib:${module}#`, '');
  return {
    graph,
    /** The places that implement a member. */
    of: (member: string) => (places.get(`lib:${module}#${member}`) ?? []).map(({ id }) => short(id)),
    /** What a function calls or hands on. */
    relations: (name: string) => (graph.relations.get(`lib:${module}#${name}`) ?? []).map(short),
    /** What a place calls. */
    calls: (place: string) => (graph.implementations.find(({ id }) => id === `lib:${module}#${place}`)?.calls ?? []).map(short),
    /** Why the calls the types cannot follow have no target. */
    untraceable: [...resolution.targets.values()].flatMap((target) => (target.kind === 'untraceable' ? [target.why] : [])),
  };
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

  it('should read the contract of what a function of such a literal returns', () => {
    const { calls } = read(`export interface Store { claims(sub: string): string }
export interface Deps { resolver: (hint: string) => string }
export interface Hooks { context?: (store: Store) => Partial<Deps> | Promise<Partial<Deps>>; later?: () => Deps }
export function defineHooks<const H extends Hooks>(hooks: H): H { return hooks; }
export const arrow = defineHooks({ context: (store) => ({ resolver: (hint: string) => store.claims(hint) }) });
export const block = defineHooks({ context: async (store) => { return { resolver: (hint: string) => store.claims(hint) }; } });
export const method = defineHooks({ context(store) { return { resolver: (hint: string) => store.claims(hint) }; } });
`);
    expect([calls('arrow/Deps.resolver'), calls('block/Deps.resolver'), calls('method/Deps.resolver')]).toEqual([['Store.claims'], ['Store.claims'], ['Store.claims']]);
  });

  it('should link every part of a union to a value only the whole union takes', () => {
    const { of } = read(`export interface Whole { kind: 'a' | 'b'; run(): void }
export interface A { kind: 'a'; run(): void }
export interface B { kind: 'b'; run(): void }
export function make(): Whole { return { kind: 'a', run() {} }; }
export function use(value: A | B): void { value.run(); }
export function pass(whole: Whole): void { use(whole); }
`);
    expect([of('A.run'), of('B.run')]).toEqual([['make/Whole.run'], ['make/Whole.run']]);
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

  it('should not take the value of a getter, or an object of a class, for a callback', () => {
    const { of } = read(`export class Failure extends Error { get status(): number { return 400; } }
export interface Response { status: number; failure: Failure; retry: () => void }
export class Retry { get run(): () => void { return () => {}; } }
export function respond(error: Failure, again: Retry): Response { return { status: error.status, failure: error, retry: again.run }; }
`);
    expect([of('Response.status'), of('Response.failure'), of('Response.retry')]).toEqual([[], [], ['respond/Response.retry']]);
  });

  it('should keep a call an implementation hands on to the object it wraps, which has the same interface', () => {
    const { of, calls } = read(`export interface Clients { find(id: string): string | undefined }
export function createClients(): Clients { return { find: (id) => id }; }
export function withRegistered(base: Clients, registered: Map<string, string>): Clients {
  return { find: (id) => registered.get(id) ?? base.find(id) };
}
`);
    expect(of('Clients.find')).toEqual(['createClients/Clients.find', 'withRegistered/Clients.find']);
    expect(calls('withRegistered/Clients.find')).toEqual(['Clients.find']);
  });

  it('should not link the parts of a union that is handed over as the same union', () => {
    const { of } = read(`export interface Code { kind: 'code'; run(): void }
export interface Refresh { kind: 'refresh'; run(): void }
export interface CodeLike { kind: 'code'; run(): void }
export function code(): Code { return { kind: 'code', run() {} }; }
export function refresh(): Refresh { return { kind: 'refresh', run() {} }; }
export function use(grant: Code | Refresh): void { grant.run(); }
export function other(grant: CodeLike | Refresh): void { grant.run(); }
export function pass(grant: Code | Refresh): void { use(grant); other(grant); }
`);
    expect([of('Code.run'), of('Refresh.run'), of('CodeLike.run')]).toEqual([['code/Code.run'], ['refresh/Refresh.run'], ['code/Code.run']]);
  });
});

describe('the functions given as values', () => {
  it('should read each side of a choice, as an implementation and as a relation', () => {
    const { of, relations, calls } = read(`export interface Views { page(): string; button?(): string }
export function defaultPage(): string { return ''; }
export function defaultButton(): string { return ''; }
export function plainButton(): string { return ''; }
export function render(page: () => string): string { return page(); }
export function viewsOf(options: Partial<Views>, plain: boolean): Views {
  return { page: options.page ?? defaultPage, button: options.button || (plain ? plainButton : defaultButton) };
}
export function show(options: Partial<Views>): string { return render(options.page ?? defaultPage); }
export function chosen(options: Partial<Views>): string { const page = options.page ?? defaultPage; return page(); }
`);
    expect([of('Views.page'), of('Views.button')]).toEqual([['viewsOf/Views.page'], ['viewsOf/Views.button']]);
    expect([calls('viewsOf/Views.page'), calls('viewsOf/Views.button')]).toEqual([['Views.page', 'defaultPage'], ['Views.button', 'plainButton', 'defaultButton']]);
    expect(relations('viewsOf')).toEqual(['Views.page', 'defaultPage', 'Views.button', 'plainButton', 'defaultButton']);
    expect([relations('show'), relations('chosen')]).toEqual([['render', 'Views.page', 'defaultPage'], ['Views.page', 'defaultPage']]);
  });

  it('should call each side of a choice a variable keeps, and the default of a destructured name', () => {
    const { calls, relations, untraceable } = read(`export interface Options { fetch?: (uri: string) => string; log?: () => void }
export interface Loader { load(uri: string): string }
export function plainFetch(uri: string): string { return uri; }
export function silent(): void {}
export function createLoader(options: Options): Loader {
  const send = options.fetch ?? plainFetch;
  const { log = silent } = options;
  return { load(uri) { log(); return send(uri); } };
}
`);
    expect(calls('createLoader/Loader.load')).toEqual(['Options.log', 'silent', 'Options.fetch', 'plainFetch']);
    expect(relations('createLoader').sort()).toEqual(['Options.fetch', 'Options.log', 'plainFetch', 'silent']);
    expect(untraceable).toEqual([]);
  });

  it('should call what each side of a choice kept in a variable stands for, whether it is called or handed on', () => {
    const { calls, relations } = read(`export interface Options { fetch?: (uri: string) => string }
export interface Loader { load(uri: string): string }
export function plainFetch(uri: string): string { return uri; }
export function leaf(uri: string): string { return uri; }
export function handed(options: Options): Loader { const load = options.fetch ?? plainFetch; return { load }; }
export function local(options: Options): Loader {
  const own = (uri: string) => leaf(uri);
  const send = options.fetch ?? own;
  return { load: (uri) => send(uri) };
}
export function written(options: Options): Loader { const load = options.fetch ?? ((uri: string) => leaf(uri)); return { load }; }
const chosen = Date.now() > 0 ? (uri: string) => leaf(uri) : plainFetch;
export function run(uri: string): string { return chosen(uri); }
export function each(uris: string[], options: Options): string[] { const send = options.fetch ?? plainFetch; return uris.map(send); }
`);
    expect([calls('handed/Loader.load'), calls('local/Loader.load'), calls('written/Loader.load')]).toEqual([['Options.fetch', 'plainFetch'], ['Options.fetch', 'leaf'], ['Options.fetch', 'leaf']]);
    expect([relations('run').sort(), relations('each').sort()]).toEqual([['leaf', 'plainFetch'], ['Options.fetch', 'plainFetch']]);
  });

  it('should read a function handed over in a property no named type declares', () => {
    const { relations } = read(`export type Resolve = (id: string) => string;
export interface Deps { resolver: Resolve }
export function lookup(id: string): string { return id; }
export function process(input: { id: string; resolveUser: Resolve }): string { return input.id; }
export function byName(): string { return process({ id: '', resolveUser: lookup }); }
export function byMember(deps: Deps): string { const resolveUser = deps.resolver; return process({ id: '', resolveUser }); }
export function table(): Record<string, Resolve> { return { a: lookup }; }
`);
    expect([relations('byName'), relations('byMember'), relations('table')]).toEqual([['process', 'lookup'], ['process', 'Deps.resolver'], ['lookup']]);
  });

  it('should take a property for a function when its type is that of a property, or is written in parentheses', () => {
    const { calls, relations } = read(`export interface Edge { inputOf: (header: string) => string }
export interface Options { inputOf?: Edge['inputOf']; other: ((header: string) => string) | undefined }
export function empty(header: string): string { return header; }
export function createEdge(options: Options): Edge { return { inputOf: options.inputOf ?? empty }; }
export function otherEdge(options: Options): Edge { return { inputOf: options.other! }; }
`);
    expect([calls('createEdge/Edge.inputOf'), calls('otherEdge/Edge.inputOf')]).toEqual([['Options.inputOf', 'empty'], ['Options.other']]);
    expect(relations('createEdge')).toEqual(['Options.inputOf', 'empty']);
  });

  it('should read a member through a type that takes it from its interface, called or rendered', () => {
    const { relations, untraceable } = read(`declare global { namespace JSX { interface IntrinsicElements { p: object } type Element = object } }
export interface PageInput { Script: (props: { src: string }) => object; id: string }
export function Button({ id, Script }: { id: string; Script: PageInput['Script'] }) { return <Script src={id} />; }
export function Dotted(props: { Script: PageInput['Script'] }) { return <props.Script src="" />; }
export function call(script: PageInput['Script']): object { return script({ src: '' }); }
export function pass(script: PageInput['Script'], id: PageInput['id']) { return <Button id={id} Script={script} />; }
`, 'a.tsx');
    expect([relations('Button'), relations('Dotted'), relations('call'), relations('pass')]).toEqual([['PageInput.Script'], ['PageInput.Script'], ['PageInput.Script'], ['Button', 'PageInput.Script']]);
    expect(untraceable).toEqual([]);
  });

  it('should read a bound function as the function', () => {
    const { calls, relations } = read(`export interface Store { put(id: string): void; mark?(id: string): void }
export function save(this: unknown, id: string): void {}
export function wrap(store: Store): Store {
  return { put: save.bind(store), ...(store.mark ? { mark: store.mark.bind(store) } : {}) };
}
`);
    expect([calls('wrap/Store.put'), calls('wrap/Store.mark')]).toEqual([['save'], ['Store.mark']]);
    expect(relations('wrap')).toEqual(['save', 'Store.mark']);
  });

  it('should not say that a call of a local function a variable names cannot be followed', () => {
    const { relations, untraceable } = read(`export function f(x: string): string { return x; }
export function g(x: string): string { return x; }
export function choice(flag: boolean, id: string): string { const run = flag ? (x: string) => f(x) : (x: string) => g(x); return run(id); }
export function alias(id: string): string { const own = (x: string) => f(x); const again = own; return again(id); }
`);
    expect([relations('choice'), relations('alias'), untraceable]).toEqual([['f', 'g'], ['f'], []]);
  });

  it('should read a returned function, the elements of an array and a default', () => {
    const { relations } = read(`export interface Route { GET?: () => void }
export function first(): void {}
export function second(): void {}
export function handlerFor(route: Route) { return route.GET; }
export function all() { return [first, second]; }
export function run(done = first, { next = second }: { next?: () => void } = {}): void { done(); next(); }
`);
    expect([relations('handlerFor'), relations('all'), relations('run')]).toEqual([['Route.GET'], ['first', 'second'], ['first', 'second']]);
  });

  it('should follow a destructured name to the member it takes', () => {
    const { relations } = read(`export type Resolve = (id: string) => string;
export interface Input { resolve?: Resolve; id: string }
export function apply(resolve: Resolve): void { resolve(''); }
export function run(input: Input): string | undefined { const { resolve, id } = input; return resolve?.(id); }
export function rename({ resolve: byId }: Input): void { if (byId !== undefined) apply(byId); }
`);
    expect([relations('run'), relations('rename')]).toEqual([['Input.resolve'], ['apply', 'Input.resolve']]);
  });

  it('should say that a call of a value a function gives cannot be followed', () => {
    const { untraceable } = read(`export type Handler = () => void;
export function handlerFor(handlers: Handler[]): Handler | undefined { return handlers[0]; }
export function run(handlers: Handler[]): void { const handler = handlerFor(handlers); handler?.(); }
`);
    expect(untraceable).toEqual(['呼び出す関数値に、カタログの関数か名前のある型のメンバーへの接続がない']);
  });

  it('should read a component an element of JSX renders as a call, and no element of HTML', () => {
    const { relations } = read(`declare global { namespace JSX { interface IntrinsicElements { div: object; section: object } type Element = object } }
export interface Views { page: (props: { title: string }) => object }
export function titleOf(id: string): string { return id; }
export function div(): object { return {}; }
export function Layout(props: { title: string; children?: object }): object { return props; }
export function render(views: Views) {
  const { page: Page } = views;
  return <Layout title={titleOf('')}><div><views.page title="" /></div><section><Page title="" /></section></Layout>;
}
`, 'a.tsx');
    expect(relations('render')).toEqual(['Layout', 'titleOf', 'Views.page']);
  });
});
