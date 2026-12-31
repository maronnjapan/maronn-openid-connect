import { describe, expect, it } from 'vitest';
import type { FunctionDescription } from '../extract/functions.js';
import { buildCodeGraph, findFunctions, type CodeRelations } from '../extract/graph.js';
import { readCodeGraph } from '../extract/templates.js';

function description(id: string): FunctionDescription {
  const name = id.slice(id.indexOf('#') + 1);
  return { id, name, package: id.slice(0, id.indexOf(':')), module: id.slice(id.indexOf(':') + 1, id.indexOf('#')), line: 1, exported: true, kind: 'other', summary: `${name}.` };
}

const PERSIST = 'hono:steps/persist.ts#persist';
const RECORD = 'hono:binding.ts#recordOf';
const CREATE = 'hono:db/kv/stores.ts#createStores';
const WRITE = 'hono:db/kv/stores.ts#write';
const SET = 'hono:store.ts#TokenStorage.set';

const AGAIN = 'hono:features/x/steps/persist.ts#persist';

const RELATIONS: CodeRelations = {
  // The calls are in the order of the code: the member before the function.
  relations: new Map([
    [PERSIST, [SET, RECORD, 'hono:removed.ts#gone']],
    [CREATE, [WRITE]],
  ]),
  members: new Map([
    [SET, {
      id: SET, type: 'TokenStorage', member: 'set', summary: 'Keep the token.', package: 'hono', module: 'store.ts', line: 3,
      implementations: [{ id: 'hono:db/kv/stores.ts#createStores/TokenStorage.set', function: CREATE, file: 'hono:db/kv/stores.ts', start: 5, end: 9, calls: [WRITE, 'hono:removed.ts#gone'] }],
    }],
  ]),
  // A step whose file exports the function of another step.
  stepFunctions: new Map([[AGAIN, PERSIST]]),
};

describe('buildCodeGraph', () => {
  const graph = buildCodeGraph(Object.fromEntries([PERSIST, RECORD, CREATE, WRITE].map((id) => [id, description(id)])), RELATIONS);

  it('should split what a function calls into functions and members, and leave out an id the graph does not hold', () => {
    expect(graph.functions[PERSIST]?.calls).toEqual([RECORD]);
    expect(graph.functions[PERSIST]?.members).toEqual([SET]);
    expect(graph.functions[RECORD]?.members).toBeUndefined();
  });

  it('should keep the function a step runs from the file of another step', () => {
    expect(graph.stepFunctions).toEqual({ [AGAIN]: PERSIST });
  });

  it('should list the callers of the functions and of the members', () => {
    expect(graph.functions[RECORD]?.calledBy).toEqual([PERSIST]);
    expect(graph.members[SET]?.calledBy).toEqual([PERSIST]);
  });

  it('should keep every implementation of a member with its lines and what it calls', () => {
    expect(graph.members[SET]?.implementations).toEqual([
      { id: 'hono:db/kv/stores.ts#createStores/TokenStorage.set', function: CREATE, file: 'hono:db/kv/stores.ts', start: 5, end: 9, calls: [WRITE] },
    ]);
  });
});

describe('findFunctions', () => {
  const graph = readCodeGraph();

  it('should find a function by its bare name in every root', () => {
    expect(findFunctions(graph, 'accessTokenRecordOf').map((card) => card.id)).toEqual([
      'hono:oidc-provider/token-binding.ts#accessTokenRecordOf',
      'nextjs:app/_oidc-provider/token-binding.ts#accessTokenRecordOf',
    ]);
  });

  it('should narrow a name to a root with root:name, and accept an id', () => {
    expect(findFunctions(graph, 'nextjs:accessTokenRecordOf').map((card) => card.id)).toEqual(['nextjs:app/_oidc-provider/token-binding.ts#accessTokenRecordOf']);
    expect(findFunctions(graph, 'core:client-auth.ts#verifyClientSecret')).toHaveLength(1);
  });
});

// templates/graph.json, as the build of the package wrote it.
describe('readCodeGraph', () => {
  const graph = readCodeGraph();

  it('should give a function of core its calls into core', () => {
    const card = graph.functions['core:client-auth.ts#verifyClientSecret'];
    expect(card?.exported).toBe(true);
    expect(card?.calls).toEqual(['core:client-auth.ts#isPublicTokenClient', 'core:client-auth.ts#verifyClientSecretHash', 'core:client-auth.ts#verifyClientSecretValue']);
  });

  it('should give a step of the Hono app its calls into core and into the app', () => {
    expect(graph.functions['hono:oidc-provider/endpoints/token/steps/authenticate-client.ts#authenticateTokenClient']?.calls).toEqual([
      'core:client-auth.ts#extractClientCredentials',
      'core:token-request.ts#resolveAuthenticatedTokenClient',
      'core:client-auth.ts#validateClientAuthMethod',
      'hono:oidc-provider/client-auth.ts#verifyPresentedClientCredential',
    ]);
  });

  it('should give a step of the Next.js app the functions of core, which it imports through a re-export', () => {
    const card = graph.functions['nextjs:app/_oidc-provider/endpoints/token/steps/authenticate-client.ts#authenticateTokenClient'];
    expect(card?.calls.filter((id) => id.startsWith('core:'))).toEqual([
      'core:client-auth.ts#extractClientCredentials',
      'core:token-request.ts#resolveAuthenticatedTokenClient',
      'core:client-auth.ts#validateClientAuthMethod',
    ]);
  });

  // `...accessTokenRecordOf(binding)`: a call after a dot that is no method of anything.
  it.each(['hono:oidc-provider', 'nextjs:app/_oidc-provider'])('should have the call a spread makes, in %s', (directory) => {
    expect(graph.functions[`${directory}/endpoints/token/steps/persist-access-token.ts#persistAccessToken`]?.calls).toContain(`${directory}/token-binding.ts#accessTokenRecordOf`);
  });

  it.each(['hono:oidc-provider', 'nextjs:app/_oidc-provider'])('should lead from the store a step writes to its implementations in memory, KV and SQL, in %s', (directory) => {
    const member = `${directory}/store.ts#AccessTokenStorage.set`;
    expect(graph.functions[`${directory}/endpoints/token/steps/persist-access-token.ts#persistAccessToken`]?.members).toEqual([member]);
    expect(graph.members[member]?.implementations.map((implementation) => implementation.file)).toEqual([
      `${directory}/db/kv/stores.ts`,
      `${directory}/db/memory/stores.ts`,
      `${directory}/db/sql/stores.ts`,
    ]);
  });

  it('should hold no function of the Hono source for the files of core', () => {
    expect(Object.keys(graph.functions).filter((id) => id.startsWith('hono:oidc-provider/core/'))).toEqual([]);
  });

  it('should give every function of every root a summary', () => {
    expect(Object.values(graph.functions).filter((card) => card.summary === '').map((card) => card.id)).toEqual([]);
  });

  it('should hold every id its relations name', () => {
    const known = (id: string) => graph.functions[id] !== undefined || graph.members[id] !== undefined;
    const named = [
      ...Object.values(graph.functions).flatMap((card) => [...card.calls, ...(card.members ?? []), ...card.calledBy]),
      ...Object.values(graph.members).flatMap((member) => [...member.calledBy, ...member.implementations.flatMap((implementation) => implementation.calls ?? [])]),
    ];
    expect([...new Set(named)].filter((id) => !known(id))).toEqual([]);
  });
});
