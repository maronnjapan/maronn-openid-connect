import { createInstrumenter } from '@vitest/istanbul-lib-instrument';
import { describe, expect, it } from 'vitest';
import { noteValues, VALUES_KEY } from '../../values.js';

/** A module as Istanbul instruments it for the bundle (istanbul.ts). */
function instrumented(code: string): string {
  return createInstrumenter({ esModules: true, compact: false, autoWrap: false, coverageVariable: '__VALUES_TEST_COVERAGE__', coverageGlobalScope: 'globalThis', coverageGlobalScopeFunc: false }).instrumentSync(code, '/values-test.ts');
}

/** What a module noted when its `run` ran: each `[kind, value]` in the order the statements came to them, and what `run` handed back or threw. */
async function noted(code: string, ...args: unknown[]): Promise<{ values: Array<[number, unknown]>; result?: unknown; thrown?: unknown; asked: number }> {
  const wrapped = noteValues(instrumented(code))?.code ?? '';
  const values: Array<[number, unknown]> = [];
  let asked = 0;
  (globalThis as Record<string, unknown>)[VALUES_KEY] = {
    at: () => {
      asked += 1;
      return asked;
    },
    of: (_at: number, value: unknown, kind: number) => {
      values.push([kind, value]);
      return value;
    },
  };
  const module = (await import(`data:text/javascript;base64,${btoa(unescape(encodeURIComponent(wrapped)))}`)) as { run: (...given: unknown[]) => unknown };
  try {
    return { values, result: await module.run(...args), asked };
  } catch (thrown) {
    return { values, thrown, asked };
  } finally {
    delete (globalThis as Record<string, unknown>)[VALUES_KEY];
  }
}

describe('the values the instrumented OP notes', () => {
  it('should note the value a declaration gives its name, and hand it on as it is', async () => {
    const { values, result } = await noted('export function run(params) { const grantType = params.grant_type; return grantType.length; }', { grant_type: 'authorization_code' });
    expect(values).toEqual([[0, 'authorization_code'], [1, 18]]);
    expect(result).toBe(18);
  });

  it('should note each name of a declaration with several', async () => {
    const { values } = await noted('export function run() { const a = 1, b = a + 1; return a + b; }');
    expect(values).toEqual([[0, 1], [0, 2], [1, 3]]);
  });

  it('should note the value an assignment gives', async () => {
    const { values } = await noted('export function run() { let scope; scope = "openid"; return scope; }');
    expect(values).toEqual([[0, 'openid'], [1, 'openid']]);
  });

  it('should note what a throw throws, and still throw it', async () => {
    const { values, thrown } = await noted('export function run() { throw new Error("invalid_grant"); }');
    expect(values).toEqual([[2, thrown]]);
    expect(thrown).toMatchObject({ message: 'invalid_grant' });
  });

  it('should note an awaited value once it is there', async () => {
    const { values, result } = await noted('export async function run() { const client = await Promise.resolve({ clientId: "client-1" }); return client.clientId; }');
    expect(values).toEqual([[0, { clientId: 'client-1' }], [1, 'client-1']]);
    expect(result).toBe('client-1');
  });

  it('should note nothing for a statement whose expression throws', async () => {
    const { values, thrown } = await noted('function fail() { throw new Error("no"); } export function run() { const value = fail(); return value; }');
    expect(values).toEqual([[2, thrown]]);
  });

  it('should note what a callback hands back, and what the statement around it comes to', async () => {
    const { values } = await noted('export function run(scopes) { const kept = scopes.filter((scope) => { return scope !== ""; }); return kept; }', ['openid', '']);
    expect(values).toEqual([[1, true], [1, false], [0, ['openid']], [1, ['openid']]]);
  });

  it('should leave a function its declaration names with that name', async () => {
    const { values, result } = await noted('export function run() { const issue = () => 1; return issue.name; }');
    expect(result).toBe('issue');
    expect(values).toEqual([[1, 'issue']]);
  });

  it('should ask where the statement is before anything of its expression runs', async () => {
    const { asked, values } = await noted('function inner() { const value = 1; return value; } export function run() { const outer = inner(); return outer; }');
    // Two statements of `run`, two of `inner`: each asked once, the outer declaration before the inner ones noted theirs.
    expect(asked).toBe(4);
    expect(values).toEqual([[0, 1], [1, 1], [0, 1], [1, 1]]);
  });

  it('should leave a module with no statement to note as it is', () => {
    expect(noteValues(instrumented('export function run() {}'))).toBeUndefined();
  });

  it('should run a module whose hooks nothing made yet, as it ran before', async () => {
    const wrapped = noteValues(instrumented('export function run() { const value = 2; return value * 2; }'))?.code ?? '';
    delete (globalThis as Record<string, unknown>)[VALUES_KEY];
    const module = (await import(`data:text/javascript;base64,${btoa(wrapped)}#fresh`)) as { run: () => number };
    const result = module.run();
    delete (globalThis as Record<string, unknown>)[VALUES_KEY];
    expect(result).toBe(4);
  });
});
