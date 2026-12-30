/**
 * What the calls of a file reach, by the types: the function of the catalog
 * a name refers to (through imports, re-exports and aliases) and the member
 * of an interface of the roots a method call reaches (through the declared
 * type of its receiver).
 *
 * Nothing is guessed from a name. A value read from a request context by a
 * string key (`c.get('transactionStore')`) has no type the analysis can
 * follow: a call on it is untraceable, and the map says so. The provider
 * hands its steps typed dependencies instead (`deps.transactionStore`), which
 * resolve like any other typed receiver.
 */
import { relative } from 'node:path';
import type { CallTarget, MemberDoc } from './model.js';
import { moduleOf, type AnalysisRoot } from './roots.js';
import { SignatureKind, SyntaxKind, isAlias, type Checker, type Node, type Project, type SourceFile, type TsSymbol, type TsType } from './ts.js';
import { any, argumentsOf, calleeOf, choicesOf, is, isFunctionLike, isFunctionValue, lineAt, nameOf, stringOf, unwrap, walk } from './ast.js';
import { Handing } from './handing.js';

/** What a name in the code may stand for: a function of the catalog or a member, or a function its file defines without a declaration the catalog reads (`const encode = () => ...`). */
export type Reference = { target: CallTarget; definition?: undefined } | { target?: undefined; definition: Node };

/** What resolve() found in one file. */
export interface FileResolution {
  /** A call, or an element of JSX that renders a component → what it calls (a call outside the catalog and the members has none). */
  targets: Map<Node, CallTarget>;
  /** A call of a variable that keeps a choice (`const send = deps.fetch ?? defaultFetch`) → what it calls when it is not its target. */
  others: Map<Node, readonly Reference[]>;
  /** A property access of an enum member (`TokenErrorCode.InvalidClient`) → its value (`invalid_client`). */
  constants: Map<Node, string>;
  /**
   * A property of an object literal, or a method of a class → the members it
   * implements: one for each interface of the type the object is given
   * (`ClientResolver & TokenClientResolver`) or the class implements, and for
   * a method of a class the method itself, which other code of the class calls.
   */
  implementations: Map<Node, readonly [string, ...string[]]>;
  /** A call of a function the frame defines itself (`const encode = (value) => ...`) → that function. */
  locals: Map<Node, Node>;
  /**
   * Functions named as values, rather than called where they are named: an
   * argument, a property, a returned value, an element of an array, a default.
   * Each side of a choice (`custom ?? defaultText`) has its own; a variable
   * that keeps a choice has what each side of that one stands for.
   */
  references: Map<Node, readonly Reference[]>;
  /** Calls of standard collection iteration APIs, whose callback invocation is known. */
  iterations: Set<Node>;
}

export interface ResolverOptions {
  repository: string;
  roots: readonly AnalysisRoot[];
  /** Whether an id is a function of the catalog. */
  isFunction(id: string): boolean;
  /** The first paragraph of a JSDoc text, on one line. */
  paragraph(text: string): string;
  /** The text the comments file holds for a member of a module (`Type.member`), which replaces its JSDoc; undefined without one. */
  docOf?(root: string, module: string, name: string): string | undefined;
}

/** The kinds of a declaration that is a member of an interface, a type literal or a class. */
const MEMBER_KINDS = new Set<number>([SyntaxKind.MethodSignature, SyntaxKind.PropertySignature, SyntaxKind.MethodDeclaration, SyntaxKind.PropertyDeclaration]);

/** A member of an interface, a type literal or a class of the roots, where it is declared. */
interface DeclaredMember {
  id: string;
  root: string;
  module: string;
  owner: string;
  node: Node | undefined;
}

/** Resolves the calls of the files of one project, keeping what it learnt about the members of the roots. */
export class Resolver {
  readonly members = new Map<string, MemberDoc>();
  private readonly aliases = new Map<number, TsSymbol>();
  private readonly declared = new Map<number, readonly DeclaredMember[]>();
  private readonly handing: Handing;

  constructor(
    private readonly project: Project,
    private readonly options: ResolverOptions,
  ) {
    this.handing = new Handing(project, (symbol) =>
      symbol.declarations.some((declaration) => this.moduleOfPath(declaration.path) !== undefined) ? this.declaredMembers(symbol).map((member) => member.id) : undefined,
    );
  }

  /** The member a value is called through → the members of the types it was handed over as (handing.ts). */
  get handed(): ReadonlyMap<string, ReadonlySet<string>> {
    return this.handing.links;
  }

  private get checker(): Checker {
    return this.project.checker;
  }

  /** The symbol an alias (an import, a re-export) refers to in the end. */
  private target(symbol: TsSymbol): TsSymbol {
    if (!isAlias(symbol)) return symbol;
    const known = this.aliases.get(symbol.id);
    if (known !== undefined) return known;
    const resolved = this.checker.getAliasedSymbol(symbol);
    const target = this.checker.isUnknownSymbol(resolved) ? symbol : resolved;
    this.aliases.set(symbol.id, target);
    return target;
  }

  /** The root and module of an absolute path, or undefined outside the roots. */
  private moduleOfPath(path: string): { root: string; module: string } | undefined {
    return moduleOf(this.options.roots, relative(this.options.repository, path).split('\\').join('/'));
  }

  /** The id of the function of the catalog a symbol is, or undefined. */
  private functionOf(symbol: TsSymbol): string | undefined {
    const declaration = symbol.declarations.find((candidate) => candidate.kind === SyntaxKind.FunctionDeclaration);
    if (declaration === undefined) return undefined;
    const place = this.moduleOfPath(declaration.path);
    if (place === undefined) return undefined;
    let name = symbol.name;
    if (name === 'default') {
      const node = declaration.resolve(this.project);
      name = nameOf(node === undefined ? undefined : any(node)['name']) ?? name;
    }
    const id = `${place.root}:${place.module}#${name}`;
    return this.options.isFunction(id) ? id : undefined;
  }

  /** The functions of the catalog a file exports from another file (`export { f } from './g.js'`): the name → the id. */
  reexports(file: SourceFile): Map<string, string> {
    const found = new Map<string, string>();
    for (const statement of file.statements as readonly Node[]) {
      if (!is(statement, SyntaxKind.ExportDeclaration) || !is(statement['exportClause'] as Node | undefined, SyntaxKind.NamedExports)) continue;
      for (const element of any(statement['exportClause'] as Node)['elements'] as Node[]) {
        const name = nameOf(any(element)['name'] as Node);
        const symbol = this.checker.getSymbolAtLocation(any(element)['name'] as Node);
        const id = symbol === undefined ? undefined : this.functionOf(this.target(symbol));
        if (name !== undefined && id !== undefined) found.set(name, id);
      }
    }
    return found;
  }

  /** The name of the interface or type alias that declares a member. */
  private ownerOf(symbol: TsSymbol, declaration: Node | undefined): string | undefined {
    const parent = symbol.getParent();
    if (parent !== undefined && !parent.name.startsWith('__')) return parent.name;
    for (let node = declaration?.parent; node !== undefined; node = node.parent) {
      if (is(node, SyntaxKind.TypeAliasDeclaration) || is(node, SyntaxKind.InterfaceDeclaration) || is(node, SyntaxKind.ClassDeclaration)) return nameOf(any(node)['name']);
      if (node.kind === SyntaxKind.SourceFile) break;
    }
    return undefined;
  }

  /** The members of the roots a symbol is declared as: one, or one for each part of an intersection that declares it. */
  private declaredMembers(symbol: TsSymbol): readonly DeclaredMember[] {
    const known = this.declared.get(symbol.id);
    if (known !== undefined) return known;
    const found: DeclaredMember[] = [];
    for (const declaration of symbol.declarations) {
      if (!MEMBER_KINDS.has(declaration.kind)) continue;
      const place = this.moduleOfPath(declaration.path);
      if (place === undefined) continue;
      const node = declaration.resolve(this.project);
      const owner = this.ownerOf(symbol, node);
      if (owner === undefined) continue;
      // A method of an object literal is not a member a caller may swap: the interface the literal implements has it.
      if (node !== undefined && is(node.parent, SyntaxKind.ObjectLiteralExpression)) continue;
      const id = `${place.root}:${place.module}#${owner}.${symbol.name}`;
      if (!found.some((member) => member.id === id)) found.push({ id, ...place, owner, node });
    }
    this.declared.set(symbol.id, found);
    return found;
  }

  /** Keep what the code says of a member it calls or implements, and give its id. */
  private keep(symbol: TsSymbol, { id, root, module, owner, node }: DeclaredMember): string {
    if (!this.members.has(id)) {
      const file = node?.getSourceFile();
      this.members.set(id, {
        id,
        type: owner,
        member: symbol.name,
        summary: this.options.paragraph(this.options.docOf?.(root, module, `${owner}.${symbol.name}`) ?? symbol.getDocumentationComment(this.checker)),
        package: root,
        module,
        line: file === undefined || node === undefined ? 1 : lineAt(file, node.getStart(file)),
      });
    }
    return id;
  }

  /** The id of the member of an interface of the roots a symbol is (`core:consent.ts#ConsentResolver.recordConsent`), or undefined. */
  memberOf(symbol: TsSymbol | undefined): string | undefined {
    return this.membersOf(symbol)[0];
  }

  /** The ids of the members a symbol is: more than one for a property an intersection has from several interfaces. */
  private membersOf(symbol: TsSymbol | undefined): string[] {
    return symbol === undefined ? [] : this.declaredMembers(symbol).map((member) => this.keep(symbol, member));
  }

  /**
   * The key a receiver was read from the request context by, and the
   * properties read off it since: `c.get('stores').authCodeStore` →
   * stores, [authCodeStore]; a name bound to such a read the same way.
   */
  private contextRead(receiver: Node, depth = 0): { key: string; path: string[] } | undefined {
    if (depth > 4) return undefined;
    const node = unwrap(receiver);
    if (is(node, SyntaxKind.CallExpression)) {
      const callee = unwrap(node['expression'] as Node);
      if (is(callee, SyntaxKind.PropertyAccessExpression) && nameOf(callee['name']) === 'get') {
        const key = stringOf((node['arguments'] as Node[])[0]);
        if (key !== undefined) return { key, path: [] };
      }
      return undefined;
    }
    if (is(node, SyntaxKind.PropertyAccessExpression)) {
      const inner = this.contextRead(node['expression'] as Node, depth + 1);
      const name = nameOf(node['name']);
      return inner === undefined || name === undefined ? undefined : { key: inner.key, path: [...inner.path, name] };
    }
    if (is(node, SyntaxKind.Identifier)) {
      const symbol = this.checker.getSymbolAtLocation(node);
      const declaration: Node | undefined = symbol?.valueDeclaration?.resolve(this.project);
      if (declaration === undefined) return undefined;
      if (is(declaration, SyntaxKind.VariableDeclaration) && declaration['initializer'] !== undefined && is(declaration['name'], SyntaxKind.Identifier)) {
        return this.contextRead(declaration['initializer'] as Node, depth + 1);
      }
      if (is(declaration, SyntaxKind.BindingElement)) {
        const pattern = declaration.parent;
        const owner = pattern?.parent;
        const property = nameOf(declaration['propertyName']) ?? nameOf(declaration['name']);
        if (is(pattern, SyntaxKind.ObjectBindingPattern) && is(owner, SyntaxKind.VariableDeclaration) && owner['initializer'] !== undefined && property !== undefined) {
          const inner = this.contextRead(owner['initializer'] as Node, depth + 1);
          return inner === undefined ? undefined : { key: inner.key, path: [...inner.path, property] };
        }
      }
    }
    return undefined;
  }

  /** Why a method call on a value read from the request context by a key reaches nothing the types tell. */
  private contextMember(receiver: Node, method: string): CallTarget | undefined {
    const read = this.contextRead(receiver);
    if (read === undefined) return undefined;
    return { kind: 'untraceable', why: `c.get('${read.key}') の型が分からない`, method };
  }

  /** The function a name defined in the same file refers to, when it is not a function of the catalog: a `const f = () => ...`, a nested function. */
  private localFunction(symbol: TsSymbol, call: Node): Node | undefined {
    const declaration: Node | undefined = symbol.valueDeclaration?.resolve(this.project);
    if (declaration === undefined || declaration.getSourceFile() !== call.getSourceFile()) return undefined;
    if (is(declaration, SyntaxKind.VariableDeclaration) && declaration['initializer'] !== undefined) {
      const value = unwrap(declaration['initializer'] as Node);
      return is(value, SyntaxKind.ArrowFunction) || is(value, SyntaxKind.FunctionExpression) ? value : undefined;
    }
    if (is(declaration, SyntaxKind.FunctionDeclaration) && !is(declaration.parent, SyntaxKind.SourceFile)) return declaration;
    return undefined;
  }

  /** The symbol an expression names: of `{ name }` the value, and of `a.name` the property. */
  private symbolOf(value: Node): TsSymbol | undefined {
    if (is(value.parent, SyntaxKind.ShorthandPropertyAssignment)) return this.checker.getShorthandAssignmentValueSymbol(value.parent);
    return this.checker.getSymbolAtLocation(is(value, SyntaxKind.PropertyAccessExpression) ? value['name'] as Node : value);
  }

  /** The property a name of an object pattern takes: `const { resolver: resolve } = input` → `resolver` of the type of `input`. */
  private destructured(declaration: Node): TsSymbol | undefined {
    if (!is(declaration, SyntaxKind.BindingElement) || declaration['dotDotDotToken'] !== undefined || !is(declaration.parent, SyntaxKind.ObjectBindingPattern)) return undefined;
    const name = nameOf(declaration['propertyName']) ?? nameOf(declaration['name']);
    const type = name === undefined ? undefined : this.checker.getTypeAtLocation(declaration.parent);
    return type === undefined ? undefined : this.checker.getPropertyOfType(this.checker.getNonNullableType(type), name as string);
  }

  /** The property a type written `PageInput['Script']` takes; undefined for any other type. */
  private indexed(type: Node | undefined): TsSymbol | undefined {
    if (!is(type, SyntaxKind.IndexedAccessType)) return undefined;
    const index = type['indexType'] as Node;
    const key = is(index, SyntaxKind.LiteralType) ? nameOf(index['literal'] as Node) : undefined;
    return key === undefined ? undefined : this.checker.getPropertyOfType(this.typeOf(type['objectType'] as Node), key);
  }

  /** Resolve the identity of a callable reference without claiming it executes where it is passed. */
  reference(node: Node): CallTarget | undefined {
    return this.referencesOf(node).find(({ target }) => target !== undefined)?.target;
  }

  /** What a name may stand for: more than one for a variable that keeps a choice (`const send = deps.fetch ?? defaultFetch`), in the order of the code. */
  private referencesOf(node: Node): Reference[] {
    const symbol = this.symbolOf(unwrap(node));
    return symbol === undefined ? [] : this.referenced(symbol, node.getSourceFile(), new Set());
  }

  /** What a symbol named in a file may stand for (referencesOf). */
  private referenced(symbol: TsSymbol, file: SourceFile, seen: Set<number>): Reference[] {
    const target = this.target(symbol);
    if (seen.has(target.id)) return [];
    seen.add(target.id);
    const fn = this.functionOf(target);
    if (fn !== undefined) return [{ target: { kind: 'function', id: fn } }];
    const member = this.memberOf(target);
    if (member !== undefined) return [{ target: { kind: 'member', id: member } }];
    const declaration: Node | undefined = target.valueDeclaration?.resolve(this.project);
    if (declaration === undefined) return [];
    const here = declaration.getSourceFile() === file;
    if (is(declaration, SyntaxKind.FunctionDeclaration)) return here && !is(declaration.parent, SyntaxKind.SourceFile) ? [{ definition: declaration }] : [];
    const property = this.destructured(declaration) ?? this.indexed(any(declaration)['type'] as Node | undefined);
    // The value of a variable, or the default of a destructured name.
    const kept = is(declaration, SyntaxKind.VariableDeclaration) || is(declaration, SyntaxKind.BindingElement) ? (declaration['initializer'] as Node | undefined) : undefined;
    return [
      ...(property === undefined ? [] : this.referenced(property, file, seen)),
      ...(kept === undefined ? [] : choicesOf(kept)).flatMap((choice): Reference[] => {
        if (isFunctionValue(choice)) return here ? [{ definition: choice }] : [];
        const named = is(choice, SyntaxKind.Identifier) || is(choice, SyntaxKind.PropertyAccessExpression) ? this.symbolOf(choice) : undefined;
        return named === undefined ? [] : this.referenced(named, file, seen);
      }),
    ];
  }

  /** Keep the functions a value hands on: each side of a choice, a function written there left out (it is read where it is). */
  private handOn(node: Node, references: Map<Node, readonly Reference[]>): void {
    for (const value of choicesOf(node)) {
      if (isFunctionLike(value) || !this.callable(value)) continue;
      const found = this.referencesOf(value);
      if (found.length > 0) references.set(value, found);
    }
  }

  /**
   * Whether a declaration or its type describes a callback. Follow symbols and
   * type aliases instead of serializing arbitrary value types: TypeScript 7's
   * synchronous API cannot serialize some inferred tuple references. A type
   * query (`typeof fetch`) is followed to the value it names, so an optional
   * hook declared as `typeof fetch | undefined` is a callback as well.
   */
  callable(node: Node, seen: Set<number> = new Set()): boolean {
    const choices = choicesOf(node);
    if (choices.length > 1) return choices.some((choice) => this.callable(choice, seen));
    const value = choices[0] as Node;
    if (isFunctionValue(value) || is(value, SyntaxKind.FunctionType) || is(value, SyntaxKind.CallSignature)) return true;
    if (is(value, SyntaxKind.ParenthesizedType)) return this.callable(value['type'] as Node, seen);
    if (is(value, SyntaxKind.IndexedAccessType)) {
      const property = this.indexed(value);
      return property !== undefined && this.declaredCallable(property, false, seen);
    }
    if (is(value, SyntaxKind.UnionType) || is(value, SyntaxKind.IntersectionType)) return (value['types'] as Node[]).some((type) => this.callable(type, seen));
    if (is(value, SyntaxKind.TypeLiteral) || is(value, SyntaxKind.InterfaceDeclaration)) return (value['members'] as Node[]).some((member) => is(member, SyntaxKind.CallSignature));
    const name = is(value, SyntaxKind.TypeReference) ? value['typeName'] as Node
      : is(value, SyntaxKind.TypeQuery) ? value['exprName'] as Node
      : is(value, SyntaxKind.PropertyAccessExpression) ? value['name'] as Node : value;
    if (!is(name, SyntaxKind.Identifier) && !is(name, SyntaxKind.QualifiedName)) return false;
    const symbol = is(value.parent, SyntaxKind.ShorthandPropertyAssignment) ? this.checker.getShorthandAssignmentValueSymbol(value.parent) : this.checker.getSymbolAtLocation(name);
    return symbol !== undefined && this.declaredCallable(symbol, is(value, SyntaxKind.TypeReference), seen);
  }

  /** Whether a declaration of a symbol describes a callback (callable); `type` when the symbol is named as a type. */
  private declaredCallable(symbol: TsSymbol, type: boolean, seen: Set<number>): boolean {
    const target = this.target(symbol);
    if (seen.has(target.id)) return false;
    seen.add(target.id);
    return target.declarations.some((declaration) => {
      const declared = declaration.resolve(this.project);
      // `Date` names a type and a value: a field of the type is no callback because the value can be called.
      if (declared === undefined || (type && is(declared, SyntaxKind.VariableDeclaration))) return false;
      if (isFunctionValue(declared) || is(declared, SyntaxKind.MethodSignature) || is(declared, SyntaxKind.CallSignature)) return true;
      // The type of a getter is that of the value it gives; a setter has none.
      const annotation = any(declared)['type'] as Node | undefined;
      if (annotation !== undefined && this.callable(annotation, seen)) return true;
      const initializer = any(declared)['initializer'] as Node | undefined;
      if (initializer !== undefined && this.callable(initializer, seen)) return true;
      if (is(declared, SyntaxKind.InterfaceDeclaration) && this.callable(declared, seen)) return true;
      const property = this.destructured(declared);
      return property !== undefined && this.declaredCallable(property, false, seen);
    });
  }

  /** Whether a callback belongs to a standard collection operation rather than an arbitrary registration method with the same name. */
  iterates(call: Node): boolean {
    const callee = is(call, SyntaxKind.CallExpression) ? calleeOf(call) : undefined;
    if (!is(callee, SyntaxKind.PropertyAccessExpression)) return false;
    const method = nameOf(callee['name']);
    if (!['map', 'forEach', 'filter', 'flatMap', 'some', 'every', 'find', 'findIndex', 'findLast', 'findLastIndex', 'reduce', 'reduceRight', 'sort', 'toSorted'].includes(method ?? '')) return false;
    const symbol = this.checker.getSymbolAtLocation(callee['name'] as Node);
    return symbol?.declarations.some((declaration) => {
      if (!/(?:^|\/)lib\.[^/]+\.d\.ts$/.test(declaration.path)) return false;
      const owner = declaration.resolve(this.project)?.parent;
      if (!is(owner, SyntaxKind.InterfaceDeclaration)) return false;
      const name = nameOf(owner['name']);
      return ['Array', 'ReadonlyArray'].includes(name ?? '') || (method === 'forEach' && ['Map', 'ReadonlyMap', 'Set', 'ReadonlySet'].includes(name ?? ''));
    }) ?? false;
  }

  /** The declaration of the signature a call uses: a function, a method, or the function type of a value. */
  private signatureOf(call: Node): Node | undefined {
    return is(call, SyntaxKind.CallExpression) ? this.checker.getResolvedSignature(call)?.declaration?.resolve(this.project) : undefined;
  }

  /** A callable parameter can retain the signature of an indexed interface property through aliases such as NonNullable<Options['load']>. */
  private signatureTarget(call: Node): CallTarget | undefined {
    let declaration = this.signatureOf(call);
    while (declaration !== undefined && !is(declaration, SyntaxKind.SourceFile)) {
      if (is(declaration, SyntaxKind.PropertySignature) || is(declaration, SyntaxKind.MethodSignature)) {
        const symbol = this.checker.getSymbolAtLocation(declaration['name'] as Node);
        const member = this.memberOf(symbol);
        if (member !== undefined) return { kind: 'member', id: member };
      }
      if (is(declaration, SyntaxKind.FunctionDeclaration) || is(declaration, SyntaxKind.Parameter)) break;
      declaration = declaration.parent;
    }
    return undefined;
  }

  /** The type a type node writes. */
  private typeOf(node: Node): TsType {
    return this.checker.getTypeFromTypeNode(node as Parameters<Checker['getTypeFromTypeNode']>[0]);
  }

  /**
   * The type a value is checked against when a type parameter only infers the
   * type of the value back: the constraint of the parameter
   * (`defineFeature<F extends Feature>(feature: F)` → Feature), the type of
   * its property for a value inside that one, and what that property returns
   * for a value its function returns (`context: () => ({ … })`).
   */
  private constraintOf(literal: Node): TsType | undefined {
    let value = literal;
    while (value.parent !== undefined && unwrap(value.parent) === unwrap(value)) value = value.parent;
    const parent = value.parent;
    if (is(parent, SyntaxKind.CallExpression)) {
      const parameters = any(this.checker.getResolvedSignature(parent).declaration?.resolve(this.project) ?? parent)['parameters'] as Node[] | undefined;
      const type = any(parameters?.[(parent['arguments'] as Node[]).indexOf(value)] ?? parent)['type'] as Node | undefined;
      if (type === undefined) return undefined;
      const declared = this.typeOf(type);
      return declared.isTypeParameter() ? this.checker.getBaseConstraintOfType(declared) : undefined;
    }
    if (is(parent, SyntaxKind.PropertyAssignment)) return this.constraintOfProperty(parent);
    if (is(parent, SyntaxKind.ArrowFunction)) return this.returnedBy(this.constraintOf(parent));
    if (!is(parent, SyntaxKind.ReturnStatement)) return undefined;
    let fn: Node | undefined = parent.parent;
    while (fn !== undefined && !isFunctionLike(fn)) fn = fn.parent;
    if (is(fn, SyntaxKind.MethodDeclaration)) return this.returnedBy(this.constraintOfProperty(fn));
    return is(fn, SyntaxKind.ArrowFunction) || is(fn, SyntaxKind.FunctionExpression) ? this.returnedBy(this.constraintOf(fn)) : undefined;
  }

  /** The type of a property of an object literal, by the constraint of the literal (constraintOf). */
  private constraintOfProperty(property: Node): TsType | undefined {
    const outer = is(property.parent, SyntaxKind.ObjectLiteralExpression) ? this.constraintOf(property.parent) : undefined;
    const name = nameOf(any(property)['name']);
    const symbol = outer === undefined || name === undefined ? undefined : this.checker.getPropertyOfType(outer, name);
    return symbol === undefined ? undefined : this.checker.getNonNullableType(this.checker.getTypeOfSymbol(symbol));
  }

  /** What a function of a type returns, or resolves to; of a union, its first part that can be called. */
  private returnedBy(type: TsType | undefined): TsType | undefined {
    const parts = type === undefined ? [] : type.isUnionType() ? type.getTypes() : [type];
    for (const part of parts) {
      const [signature] = this.checker.getSignaturesOfType(part, SignatureKind.Call);
      if (signature !== undefined) return this.checker.getAwaitedType(signature.getReturnType());
    }
    return undefined;
  }

  /** The members of the interfaces a property of an object literal implements. A nested spread/conditional object inherits the contract of the receiving outer object. */
  private contextualMembers(literal: Node, name: string): string[] {
    for (let current: Node | undefined = literal; current !== undefined; current = current.parent) {
      if (current !== literal && isFunctionLike(current)) break;
      // Only a spread forwards the outer object's contract. A nested property
      // or a call argument is a different value, even when its method has the
      // same name as an outer member.
      if (current !== literal && (is(current, SyntaxKind.PropertyAssignment) || is(current, SyntaxKind.CallExpression) || is(current, SyntaxKind.VariableDeclaration) || is(current, SyntaxKind.ReturnStatement))) break;
      if (!is(current, SyntaxKind.ObjectLiteralExpression)) continue;
      const type = this.checker.getContextualType(current as Parameters<Checker['getContextualType']>[0]);
      if (type === undefined) continue;
      const members = this.membersOf(this.checker.getPropertyOfType(this.checker.getNonNullableType(type) ?? type, name));
      if (members.length > 0) return members;
      const constraint = this.constraintOf(current);
      const constrained = constraint === undefined ? [] : this.membersOf(this.checker.getPropertyOfType(constraint, name));
      if (constrained.length > 0) return constrained;
    }
    return [];
  }

  /** The methods of a class, each with the members of the interfaces and the classes it stands for, and itself. */
  private classMethods(declaration: Node): Array<{ method: Node; members: string[] }> {
    const heritage = ((any(declaration)['heritageClauses'] as Node[] | undefined) ?? []).flatMap((clause) => any(clause)['types'] as Node[]);
    const contracts = heritage.length === 0 ? [] : this.checker.getTypeAtLocation(heritage);
    return (any(declaration)['members'] as Node[]).flatMap((method) => {
      const written = is(method, SyntaxKind.MethodDeclaration)
        ? method['body'] !== undefined
        : is(method, SyntaxKind.PropertyDeclaration) && method['initializer'] !== undefined && isFunctionValue(unwrap(method['initializer'] as Node));
      const name = nameOf(any(method)['name']);
      if (!written || name === undefined) return [];
      const own = this.checker.getSymbolAtLocation(any(method)['name'] as Node);
      return [{
        method,
        members: [
          ...contracts.flatMap((contract) => this.membersOf(this.checker.getPropertyOfType(contract, name))),
          // Its own name is a member of the graph only where the code calls it.
          ...(own === undefined ? [] : this.declaredMembers(own).map((member) => member.id)),
        ],
      }];
    });
  }

  /** Why a callable in the analyzed sources has no traceable contract; external library operations are ordinary actions. */
  private missingTarget(call: Node): CallTarget | undefined {
    const value = calleeOf(call) as Node;
    const read = this.contextRead(value);
    if (read !== undefined) return { kind: 'untraceable', why: `c.get('${read.key}') から取り出した関数の実装を特定できない` };
    const name = is(value, SyntaxKind.PropertyAccessExpression) ? value['name'] as Node : value;
    const symbol = this.checker.getSymbolAtLocation(name);
    const target = symbol === undefined ? undefined : this.target(symbol);
    if (target?.declarations.some((declaration) => this.moduleOfPath(declaration.path) !== undefined) !== true) return undefined;
    const declaration = target.valueDeclaration?.resolve(this.project);
    if (is(declaration, SyntaxKind.Parameter)) return { kind: 'untraceable', why: '関数引数の実装は呼び出し側から渡されるため特定できない' };
    // A value a function gives (`const handler = handlerFor(route)`) is callable by its type alone.
    const signature = this.callable(value) ? undefined : this.signatureOf(call);
    if (signature === undefined ? this.callable(value) : this.moduleOfPath(signature.getSourceFile().fileName) !== undefined) return { kind: 'untraceable', why: '呼び出す関数値に、カタログの関数か名前のある型のメンバーへの接続がない', ...(is(value, SyntaxKind.PropertyAccessExpression) ? { method: nameOf(value['name']) } : {}) };
    return undefined;
  }

  /** Resolve the calls, the enum constants of the errors thrown and the implementations of members inside some bodies of a file. */
  resolve(bodies: readonly Node[]): FileResolution {
    const result: FileResolution = { targets: new Map(), others: new Map(), constants: new Map(), implementations: new Map(), locals: new Map(), references: new Map(), iterations: new Set() };
    const calls: Array<{ call: Node; name: Node | undefined; receiver: Node | undefined; method: string | undefined }> = [];
    const literals: Node[] = [];
    const classes: Node[] = [];
    const thrown: Node[] = [];
    const given: Node[] = [];
    for (const body of bodies) {
      walk(body, (node) => {
        const callee = calleeOf(node);
        if (callee !== undefined) {
          if (is(callee, SyntaxKind.Identifier)) calls.push({ call: node, name: callee, receiver: undefined, method: undefined });
          else if (is(callee, SyntaxKind.PropertyAccessExpression)) calls.push({ call: node, name: callee['name'] as Node, receiver: callee['expression'] as Node, method: nameOf(callee['name']) });
          else if (is(callee, SyntaxKind.ElementAccessExpression)) calls.push({ call: node, name: undefined, receiver: callee['expression'] as Node, method: undefined });
          else {
            calls.push({ call: node, name: undefined, receiver: undefined, method: undefined });
            given.push(callee);
          }
          given.push(...argumentsOf(node));
        } else if (is(node, SyntaxKind.ObjectLiteralExpression)) {
          literals.push(node);
        } else if (is(node, SyntaxKind.ClassDeclaration) || is(node, SyntaxKind.ClassExpression)) {
          classes.push(node);
        } else if (is(node, SyntaxKind.ThrowStatement)) {
          const expression = unwrap(node['expression'] as Node);
          if (is(expression, SyntaxKind.NewExpression)) {
            const first = (expression['arguments'] as Node[] | undefined)?.[0];
            if (first !== undefined && is(first, SyntaxKind.PropertyAccessExpression)) thrown.push(first);
          }
        }
        given.push(...handedOnBy(node));
        return true;
      });
    }
    const named = calls.filter((entry) => entry.name !== undefined);
    const symbols = named.length === 0 ? [] : this.checker.getSymbolAtLocation(named.map((entry) => entry.name as Node));
    named.forEach((entry, index) => {
      const symbol = symbols[index];
      const target = symbol === undefined ? undefined : this.target(symbol);
      if (target !== undefined) {
        const fn = this.functionOf(target);
        if (fn !== undefined) {
          result.targets.set(entry.call, { kind: 'function', id: fn });
          return;
        }
        const member = this.memberOf(target);
        if (member !== undefined) {
          result.targets.set(entry.call, { kind: 'member', id: member });
          return;
        }
        if (entry.receiver === undefined) {
          const local = this.localFunction(target, entry.call);
          if (local !== undefined) {
            result.locals.set(entry.call, local);
            return;
          }
        }
      }
      // A method of a value the types do not know (any): one read from the request context by a key.
      if (entry.receiver !== undefined && entry.method !== undefined && (symbol === undefined || target === undefined)) {
        const member = this.contextMember(entry.receiver, entry.method);
        if (member !== undefined) result.targets.set(entry.call, member);
      }
      if (!result.targets.has(entry.call)) {
        const references = this.referencesOf(calleeOf(entry.call) as Node);
        const first = references.find(({ target }) => target !== undefined) ?? references[0];
        const others = references.filter((reference) => reference !== first);
        if (first?.definition !== undefined) result.locals.set(entry.call, first.definition);
        const found = first === undefined ? this.signatureTarget(entry.call) ?? this.missingTarget(entry.call) : first.target;
        if (found !== undefined) result.targets.set(entry.call, found);
        if (others.length > 0) result.others.set(entry.call, others);
      }
    });
    for (const entry of calls) {
      if (entry.name !== undefined) continue;
      const callee = calleeOf(entry.call) as Node;
      const read = this.contextRead(callee) ?? (entry.receiver === undefined ? undefined : this.contextRead(entry.receiver));
      if (read !== undefined) result.targets.set(entry.call, { kind: 'untraceable', why: `c.get('${read.key}') から取り出した関数の実装を特定できない` });
      else if (this.callable(callee)) result.targets.set(entry.call, { kind: 'untraceable', why: '式から得た関数値の実装を特定できない' });
    }

    // Passing a named function is a registration, not an invocation. Keep its identity separately.
    for (const value of given) this.handOn(value, result.references);
    for (const { call } of calls) if (this.iterates(call)) result.iterations.add(call);
    // The code of an error: an enum member, or a property of a `const` object whose type is a literal.
    const types = thrown.length === 0 ? [] : this.checker.getTypeAtLocation(thrown);
    thrown.forEach((node, index) => {
      const type = types[index];
      if (type !== undefined && (type.isStringLiteralType() || type.isNumberLiteralType())) {
        result.constants.set(node, String(type.value));
        return;
      }
      const value = this.checker.getConstantValue(node);
      if (typeof value === 'string' || typeof value === 'number') result.constants.set(node, String(value));
    });
    for (const literal of literals) {
      const properties = (any(literal)['properties'] as Node[]).filter((property) => {
        if (property.kind === SyntaxKind.MethodDeclaration) return true;
        if (is(property, SyntaxKind.ShorthandPropertyAssignment)) return this.callable(property['name'] as Node);
        if (property.kind !== SyntaxKind.PropertyAssignment) return false;
        return this.callable(any(property)['initializer'] as Node);
      });
      if (properties.length === 0) continue;
      for (const property of properties) {
        const name = nameOf(any(property)['name']);
        if (name === undefined) continue;
        const [member, ...others] = this.contextualMembers(literal, name);
        if (member !== undefined) result.implementations.set(property, [member, ...others]);
        // Handed on whether or not a named type declares the property.
        if (is(property, SyntaxKind.PropertyAssignment)) this.handOn(property['initializer'] as Node, result.references);
        else if (is(property, SyntaxKind.ShorthandPropertyAssignment)) this.handOn(property['name'] as Node, result.references);
      }
    }
    for (const declaration of classes) {
      for (const { method, members: [member, ...others] } of this.classMethods(declaration)) if (member !== undefined) result.implementations.set(method, [member, ...others]);
    }
    for (const body of bodies) this.handing.read(body);
    return result;
  }
}

/**
 * The values a node other than a call hands on: a returned value, the elements
 * of an array, the default of a parameter or of a destructured name, and the
 * sides of a choice a variable keeps. A variable that keeps one function is
 * read where it is used (Resolver.reference).
 */
function handedOnBy(node: Node): readonly Node[] {
  if (is(node, SyntaxKind.ReturnStatement)) return node['expression'] === undefined ? [] : [node['expression'] as Node];
  if (is(node, SyntaxKind.ArrowFunction)) return is(node['body'] as Node, SyntaxKind.Block) ? [] : [node['body'] as Node];
  if (is(node, SyntaxKind.ArrayLiteralExpression)) return node['elements'] as Node[];
  if (is(node, SyntaxKind.Parameter) || is(node, SyntaxKind.BindingElement)) return node['initializer'] === undefined ? [] : [node['initializer'] as Node];
  if (!is(node, SyntaxKind.VariableDeclaration) || node['initializer'] === undefined) return [];
  const choices = choicesOf(node['initializer'] as Node);
  return choices.length > 1 ? choices : [];
}
