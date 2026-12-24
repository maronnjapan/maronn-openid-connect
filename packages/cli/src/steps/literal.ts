/**
 * Read how steps.config.ts writes the object it gives to defineSteps(). What
 * the file evaluates to depends on where it is evaluated: a condition can
 * leave a function out while the code is generated, and list it in the running
 * provider, which then has no call for it. So the steps, their arrays and the
 * routes must be written out, and an array that evaluates to no function must
 * be written as [].
 *
 * JavaScript itself says where an array or an object ends: the text up to a
 * closing bracket is the whole of it once it parses. A bracket, a quote or a
 * comma in a string, a comment or a regular expression is then never misread.
 */

/** Whitespace and comments. Nothing follows it in the pattern, so it never backtracks. */
const BLANK = /(?:\s|\/\/[^\n\r\u2028\u2029]*|\/\*[\s\S]*?\*\/)*/y;
const KEY = /(['"])([^'"\\\n]+)\1|[\w$]+/y;

/** Path of the endpoint → step id → whether the array is written as [] (comments aside). */
export type WrittenSteps = Readonly<Record<string, Readonly<Record<string, boolean>>>>;

/**
 * The code is JavaScript that parses, with its lines as in the file. Refuses,
 * with the line, the first part of the object that is not written out.
 */
export function readWrittenSteps(code: string, refuse: (line: number) => never): WrittenSteps {
  const reader = new Reader(code, refuse);
  const paths: Record<string, Record<string, boolean>> = {};
  reader.call('defineSteps');
  reader.list('{', '}', () => {
    const path = reader.key();
    if (path === 'routes') {
      reader.list('[', ']', () => reader.literal('{', '}'));
      return;
    }
    const steps: Record<string, boolean> = {};
    reader.list('{', '}', () => {
      const id = reader.key();
      steps[id] = reader.isEmptyArray();
      reader.literal('[', ']');
    });
    paths[path] = steps;
  });
  reader.endCall();
  return paths;
}

class Reader {
  private at: number;

  constructor(
    private readonly code: string,
    private readonly refuse: (line: number) => never,
  ) {
    const start = /^export default /m.exec(code);
    this.at = start === null ? 0 : start.index + start[0].length;
  }

  call(name: string): void {
    this.expect(name);
    this.expect('(');
  }

  /** The end of the call and of its statement: a condition after it could choose another object. */
  endCall(): void {
    this.take(',');
    this.expect(')');
    this.skipBlank();
    if (!/^(?:$|[;\w$'"{])/.test(this.code.slice(this.at, this.at + 1))) this.fail();
  }

  /** The entries of an array or an object, with read() for each of them. */
  list(open: string, close: string, read: () => void): void {
    this.expect(open);
    while (!this.take(close)) {
      read();
      if (this.take(',')) continue;
      this.expect(close);
      return;
    }
  }

  /** The key of a property, up to its colon. A spread, a computed key and a shorthand have none. */
  key(): string {
    this.skipBlank();
    KEY.lastIndex = this.at;
    const match = KEY.exec(this.code);
    if (match === null) this.fail();
    this.at += match[0].length;
    this.expect(':');
    return match[2] ?? match[0];
  }

  isEmptyArray(): boolean {
    const before = this.at;
    const empty = this.take('[') && this.take(']');
    this.at = before;
    return empty;
  }

  /** An array or an object literal, whole. */
  literal(open: string, close: string): void {
    this.skipBlank();
    if (!this.code.startsWith(open, this.at)) this.fail();
    let end = this.code.indexOf(close, this.at);
    while (end !== -1 && !isExpression(this.code.slice(this.at, end + 1))) end = this.code.indexOf(close, end + 1);
    if (end === -1) this.fail();
    this.at = end + 1;
  }

  private take(text: string): boolean {
    this.skipBlank();
    if (!this.code.startsWith(text, this.at)) return false;
    this.at += text.length;
    return true;
  }

  private expect(text: string): void {
    if (!this.take(text)) this.fail();
  }

  private fail(): never {
    return this.refuse(this.code.slice(0, this.at).split('\n').length);
  }

  private skipBlank(): void {
    BLANK.lastIndex = this.at;
    this.at += BLANK.exec(this.code)?.[0].length ?? 0;
  }
}

/** Whether the text parses as an expression. It is not run. */
function isExpression(text: string): boolean {
  try {
    // The line break ends a comment the text was cut in.
    new Function(`"use strict"; return (${text}\n);`);
    return true;
  } catch {
    return false;
  }
}
