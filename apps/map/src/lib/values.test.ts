import { describe, expect, it } from 'vitest';
import type { NodeValue, ValueSummary } from '@maronn-openid-connect/map-analysis/traced';
import type { TreeNode } from '../types';
import { givenName, resultLine, resultOfNode, thrownText, valueOfNode, valueRows, valueText } from './values';

const CLIENT: ValueSummary = { is: 'object', entries: [['clientId', 'client-1'], ['scopes', { is: 'array', items: ['openid', 'profile'], length: 2 }], ['secret', { is: 'undefined' }]] };

describe('valueText', () => {
  it('should write a string in quotes, and a number, a boolean, null and undefined as they are', () => {
    expect(['authorization_code', 300, false, null, { is: 'undefined' } as const].map((value) => valueText(value))).toEqual(['"authorization_code"', '300', 'false', 'null', 'undefined']);
  });

  it('should write an object with its members and an array with its items', () => {
    expect(valueText(CLIENT)).toBe('{clientId: "client-1", scopes: ["openid", "profile"], secret: undefined}');
  });

  it('should end a string the OP cut with an ellipsis inside its quotes', () => {
    expect(valueText({ is: 'string', text: 'eyJhbGciOi', length: 700 })).toBe('"eyJhbGciOi…"');
  });

  it('should name the class of an object that has one, and say what has no members in its words', () => {
    expect([valueText({ is: 'object', name: 'Response', entries: [['status', 200]] }), valueText({ is: 'other', text: 'CryptoKey(private, RSASSA-PKCS1-v1_5)' })]).toEqual(['Response {status: 200}', 'CryptoKey(private, RSASSA-PKCS1-v1_5)']);
  });

  it('should mark the members and the items the OP did not keep', () => {
    expect([valueText({ is: 'object', entries: [['a', 1]], more: 3 }), valueText({ is: 'array', items: [1, 2], length: 9 })]).toEqual(['{a: 1, …}', '[1, 2, …]']);
  });

  it('should fold what is nested before it cuts the line', () => {
    expect(valueText(CLIENT, 50)).toBe('{clientId: "client-1", scopes: […], secret: undefined}'.slice(0, 49) + '…');
    expect(valueText(CLIENT, 56)).toBe('{clientId: "client-1", scopes: […], secret: undefined}');
  });

  it('should quote a member name that is no identifier', () => {
    expect(valueText({ is: 'object', entries: [['Content-Type', 'application/json']] })).toBe('{"Content-Type": "application/json"}');
  });
});

describe('givenName', () => {
  it('should read the name a declaration or an assignment gives its value', () => {
    expect([givenName('const grantType = validateTokenGrantType(params, tokenClient)'), givenName('tokenResponse.id_token = await issueIdToken(…)'), givenName('let scope = requested ?? granted')]).toEqual(['grantType', 'tokenResponse.id_token', 'scope']);
  });

  it('should read no name from a pattern, a call, a comparison or a return', () => {
    expect([givenName('const { tokenClient, authenticatedClientId } = await authenticateTokenClient(…)'), givenName('await store.save(record)'), givenName('a === b'), givenName('return respondToken(tokenResponse)')]).toEqual([undefined, undefined, undefined, undefined]);
  });
});

describe('resultLine', () => {
  it('should say the name and the value of a statement that names its value', () => {
    expect(resultLine({ code: 'const grantType = validateTokenGrantType(params, tokenClient)' }, { kind: 'given', value: 'authorization_code' })).toBe('grantType = "authorization_code"');
  });

  it('should say the value alone for a pattern and for a return', () => {
    const value: ValueSummary = { is: 'object', entries: [['authenticatedClientId', 'client-1']] };
    expect([resultLine({ code: 'const { authenticatedClientId } = await authenticateTokenClient(…)' }, { kind: 'given', value }), resultLine({ code: 'return grantType' }, { kind: 'returned', value: 'authorization_code' })]).toEqual(['{authenticatedClientId: "client-1"}', '"authorization_code"']);
  });

  it('should say the class and the message of an error thrown', () => {
    const thrown: NodeValue = { kind: 'thrown', value: { is: 'object', name: 'TokenError', entries: [['message', 'Authorization code not found'], ['error', 'invalid_grant']] } };
    expect(resultLine({ code: 'throw new TokenError(…)' }, thrown)).toBe('TokenError: Authorization code not found');
  });

  it('should cut a line too long for its box', () => {
    expect(resultLine({ code: 'const accessToken = await issue(…)' }, { kind: 'given', value: 'a'.repeat(80) }, 40)).toHaveLength(40);
  });
});

describe('thrownText', () => {
  it('should write what was thrown that is no error as any value', () => {
    expect(thrownText('stop')).toBe('"stop"');
  });
});

describe('valueOfNode', () => {
  const call = (id: string, step?: string): TreeNode => ({ id, kind: 'call', lines: [1, 1], code: `${id}()`, ...(step === undefined ? {} : { step: { id: step, label: step } }) });
  const block: TreeNode = { id: 'b', kind: 'block', lines: [1, 3], code: '[validate]', step: { id: 'validate', label: '検証する' }, branches: [{ key: 'body', label: '', nodes: [call('b0', 'validate'), call('b1')] }] };

  it('should give a node its own value', () => {
    expect(valueOfNode(call('b0'), new Map([['b0', { kind: 'given', value: 1 }]]))).toEqual({ kind: 'given', value: 1 });
  });

  it('should give the block of a step the value of the statement of the step in it', () => {
    expect(valueOfNode(block, new Map<string, NodeValue>([['b0', { kind: 'given', value: 'step' }], ['b1', { kind: 'given', value: 'after' }]]))).toEqual({ kind: 'given', value: 'step' });
  });

  it('should give the block of a step whose statement has no value the last value in it', () => {
    expect(valueOfNode(block, new Map<string, NodeValue>([['b1', { kind: 'given', value: 'after' }]]))).toEqual({ kind: 'given', value: 'after' });
  });

  it('should not give the block of a step what a return or a throw inside it came to', () => {
    expect(valueOfNode(block, new Map<string, NodeValue>([['b1', { kind: 'returned', value: 'answer' }]]))).toBeUndefined();
  });

  it('should say the code of the statement that came to the value, so the box of a step names it', () => {
    const step: TreeNode = { ...block, branches: [{ key: 'body', label: '', nodes: [{ ...call('b0', 'validate'), code: 'const grantType = validateTokenGrantType(params, tokenClient)' }] }] };
    const result = resultOfNode(step, new Map<string, NodeValue>([['b0', { kind: 'given', value: 'authorization_code' }]]));
    expect(result === undefined ? undefined : resultLine(result, result.came)).toBe('grantType = "authorization_code"');
  });

  it('should give nothing without values, and for a node that has none', () => {
    expect([valueOfNode(block, undefined), valueOfNode(call('x'), new Map())]).toEqual([undefined, undefined]);
  });
});

describe('valueRows', () => {
  it('should list the members of an object, a row each, and count those the OP left out', () => {
    const scopes: ValueSummary = { is: 'array', items: ['openid'], length: 1 };
    expect(valueRows({ is: 'object', entries: [['clientId', 'client-1'], ['scopes', scopes]], more: 2 })).toEqual({
      rows: [
        { name: 'clientId', text: '"client-1"' },
        { name: 'scopes', text: '["openid"]', inside: scopes },
      ],
      more: 2,
    });
  });

  it('should list the items of an array by their index', () => {
    expect(valueRows({ is: 'array', items: ['openid', 'profile'], length: 5 })).toMatchObject({ rows: [{ name: '0' }, { name: '1' }], more: 3 });
  });

  it('should list nothing for a value with no members', () => {
    expect(valueRows('authorization_code')).toEqual({ rows: [], more: 0 });
  });

  it('should give a member nothing to open when it is empty or has no members', () => {
    const rows = valueRows({ is: 'object', entries: [['headers', { is: 'object', entries: [] }], ['key', { is: 'other', text: 'CryptoKey(private, RS256)' }]] }).rows;
    expect(rows.map((row) => row.inside)).toEqual([undefined, undefined]);
  });
});
