/**
 * The types a value passes through: a store made as `ClientAssertionJtiStorage`
 * and given to a function that takes a `ClientAssertionJtiStore` is called
 * through a member no object implements by name. The types say the first is
 * handed over as the second, so the implementations of the first are those of
 * the second as well.
 *
 * Every place that gives a value a type is read: an argument, a property, a
 * variable with a type and a returned value. Two types declared apart are
 * compared by the names of their members, and the properties they share the
 * same way (a bag of stores given as another bag of stores).
 */
import { any, is, unwrap, walk } from './ast.js';
import { SyntaxKind, type Checker, type Node, type Project, type TsSymbol, type TsType } from './ts.js';

/** How many properties deep two types are compared: a bag of stores, and the members of a store. */
const DEPTH = 2;

/** A property of a type the code of the roots declares, with the members it is; none for one of a type without a name. */
interface Property {
  symbol: TsSymbol;
  members: readonly string[];
}

/** The expressions whose value is made where they are written, with the contract they are given (Resolver.contextualMembers) or none. */
const MADE = new Set<number>([
  SyntaxKind.ObjectLiteralExpression, SyntaxKind.ArrayLiteralExpression, SyntaxKind.ArrowFunction, SyntaxKind.FunctionExpression,
  SyntaxKind.StringLiteral, SyntaxKind.NoSubstitutionTemplateLiteral, SyntaxKind.TemplateExpression, SyntaxKind.NumericLiteral, SyntaxKind.RegularExpressionLiteral,
  SyntaxKind.TrueKeyword, SyntaxKind.FalseKeyword, SyntaxKind.NullKeyword, SyntaxKind.PrefixUnaryExpression,
]);

/** The expression a node gives to a type: the argument, the initializer, the returned value. */
function givenBy(node: Node): Node[] {
  if (is(node, SyntaxKind.CallExpression) || is(node, SyntaxKind.NewExpression)) return (node['arguments'] as Node[] | undefined) ?? [];
  if (is(node, SyntaxKind.PropertyAssignment)) return [node['initializer'] as Node];
  if (is(node, SyntaxKind.ShorthandPropertyAssignment)) return [node['name'] as Node];
  if (is(node, SyntaxKind.VariableDeclaration)) return node['type'] === undefined || node['initializer'] === undefined ? [] : [node['initializer'] as Node];
  if (is(node, SyntaxKind.ReturnStatement)) return node['expression'] === undefined ? [] : [node['expression'] as Node];
  if (is(node, SyntaxKind.ArrowFunction)) return is(node['body'] as Node, SyntaxKind.Block) ? [] : [node['body'] as Node];
  return [];
}

/** Reads the types the values of some files are handed over as (see the module comment). */
export class Handing {
  /** A member a value is called through → the members of the types the value had before. */
  readonly links = new Map<string, Set<string>>();
  private readonly properties = new Map<number, ReadonlyMap<string, Property>>();
  /** Two types compared, by id → how deep. */
  private readonly compared = new Map<string, number>();

  constructor(
    private readonly project: Project,
    /** The members of the roots a symbol is declared as, by id; undefined for a symbol the roots do not declare. */
    private readonly membersOf: (symbol: TsSymbol) => readonly string[] | undefined,
  ) {}

  private get checker(): Checker {
    return this.project.checker;
  }

  /** The object types a type stands for: itself without null and undefined, or the parts of a union. */
  private partsOf(type: TsType): readonly TsType[] {
    const given = this.checker.getNonNullableType(type);
    const parts = given.isUnionType() ? given.getTypes() : [given];
    return parts.filter((part) => part.isObjectType() || part.isIntersectionType());
  }

  /** The properties of a type the roots declare, by name. */
  private propertiesOf(type: TsType): ReadonlyMap<string, Property> {
    const known = this.properties.get(type.id);
    if (known !== undefined) return known;
    const found = new Map<string, Property>();
    for (const symbol of this.checker.getPropertiesOfType(type)) {
      const members = this.membersOf(symbol);
      if (members !== undefined) found.set(symbol.name, { symbol, members });
    }
    this.properties.set(type.id, found);
    return found;
  }

  /**
   * Link the members of the type a value is expected as to those of the type
   * it has. A part of a union is handed over as itself when the other union
   * has it, else as the parts it may be assigned to: every part when only the
   * union as a whole takes it (`{ kind: 'a' | 'b' }` as `A | B`).
   */
  private compare(given: TsType, expected: TsType, depth: number): void {
    const parts = this.partsOf(expected);
    for (const from of this.partsOf(given)) {
      if (parts.some((to) => to.id === from.id)) continue;
      const taken = parts.length > 1 ? parts.filter((to) => this.checker.isTypeAssignableTo(from, to)) : parts;
      for (const to of taken.length > 0 ? taken : parts) {
        const key = `${from.id}:${to.id}`;
        if ((this.compared.get(key) ?? 0) >= depth) continue;
        this.compared.set(key, depth);
        const own = this.propertiesOf(from);
        for (const [name, property] of this.propertiesOf(to)) {
          const source = own.get(name);
          if (source === undefined || source.symbol.id === property.symbol.id) continue;
          for (const member of property.members) {
            const others = source.members.filter((id) => !property.members.includes(id));
            if (others.length > 0) this.links.set(member, new Set([...(this.links.get(member) ?? []), ...others]));
          }
          if (depth > 1) {
            const [a, b] = this.checker.getTypeOfSymbol([source.symbol, property.symbol]) as [TsType, TsType];
            this.compare(a, b, depth - 1);
          }
        }
      }
    }
  }

  /** Read the values a node hands over. */
  read(body: Node): void {
    const values: Node[] = [];
    walk(body, (node) => {
      for (const value of givenBy(node)) if (!MADE.has(unwrap(value).kind)) values.push(value);
      return true;
    });
    if (values.length === 0) return;
    const types = this.checker.getTypeAtLocation(values);
    values.forEach((value, index) => {
      const given = types[index];
      if (given === undefined || !this.partsOf(given).some((part) => this.propertiesOf(part).size > 0)) return;
      const expected = this.checker.getContextualType(any(value) as Parameters<Checker['getContextualType']>[0]);
      if (expected !== undefined) this.compare(given, expected, DEPTH);
    });
  }
}
