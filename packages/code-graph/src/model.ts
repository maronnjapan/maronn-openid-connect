/**
 * The relations of the code as data: what a call reaches, a member of an
 * interface and the places that implement it. This module has no code and
 * imports nothing, so a page can import its types
 * (`@maronn-openid-connect/code-graph/model`).
 */

/** What a call calls. */
export type CallTarget =
  | { kind: 'function'; id: string }
  | { kind: 'member'; id: string }
  /**
   * A call whose target the types do not tell: a value read by a string key
   * (`c.get('store')`) of no known type. `method` is the name it calls
   * (`recordGrant` of `c.get('consentResolver')?.recordGrant(…)`), when it
   * calls a method.
   */
  | { kind: 'untraceable'; why: string; method?: string };

/** One place that implements a member of an interface: a property or a method of an object literal, or a method of a class. */
export interface Implementation {
  /**
   * `<root>:<module>#<owner>/<Type>.<member>`: the owner is the function (or
   * the constant) at the top level of the file that holds the object literal,
   * or the class, so an implementation keeps its id when lines move. One that
   * implements the member of several interfaces is named by the first. A second
   * implementation of the member in the same owner ends in `~2`.
   */
  id: string;
  /** The function of the catalog that holds the object literal; absent for one a constant of the module holds. */
  function?: string;
  /** The file, `<root>:<module>`. */
  file: string;
  /** The first and the last line of the property. */
  start: number;
  end: number;
  /** The functions of the catalog and the members it calls, by id, in the order of the code. */
  calls?: string[];
}

/** A member of an interface or a type literal of the roots. */
export interface MemberDoc {
  /** `<root>:<module>#<Type>.<member>`. */
  id: string;
  type: string;
  member: string;
  summary: string;
  package: string;
  module: string;
  line: number;
  /** The functions whose object literals implement it. */
  implementedBy?: string[];
  /** Every place that implements it, with its lines. */
  implementations?: Implementation[];
  /**
   * What its implementations call, across every implementation: functions of
   * the catalog and other interface members (a resolver's method that reads a
   * store calls the store's member). A change below one of them reaches every
   * call of this member.
   */
  calls?: string[];
}
