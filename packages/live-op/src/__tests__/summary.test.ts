import { describe, expect, it } from 'vitest';
import { summarize } from '../summary.js';

describe('the summary of a value of the OP', () => {
  it('should keep a string, a number, a boolean and null as they are', () => {
    expect([summarize('authorization_code').summary, summarize(300).summary, summarize(false).summary, summarize(null).summary]).toEqual(['authorization_code', 300, false, null]);
  });

  it('should say undefined, which JSON has no word for', () => {
    expect(summarize(undefined).summary).toEqual({ is: 'undefined' });
  });

  it('should cut a long string and keep its whole length', () => {
    const token = 'a'.repeat(700);
    expect(summarize(token).summary).toEqual({ is: 'string', text: 'a'.repeat(160), length: 700 });
  });

  it('should keep the members of a plain object, and those of the objects in it', () => {
    expect(summarize({ grantType: 'authorization_code', client: { clientId: 'client-1', scopes: ['openid', 'profile'] }, nonce: undefined }).summary).toEqual({
      is: 'object',
      entries: [
        ['grantType', 'authorization_code'],
        ['client', { is: 'object', entries: [['clientId', 'client-1'], ['scopes', { is: 'array', items: ['openid', 'profile'], length: 2 }]] }],
        ['nonce', { is: 'undefined' }],
      ],
    });
  });

  it('should name the class of an object that is not a plain one', () => {
    class TokenError extends Error {
      constructor(
        readonly error: string,
        message: string,
      ) {
        super(message);
        this.name = 'TokenError';
      }
    }
    expect(summarize(new TokenError('invalid_grant', 'Authorization code has expired')).summary).toEqual({ is: 'object', name: 'TokenError', entries: [['message', 'Authorization code has expired'], ['error', 'invalid_grant']] });
  });

  it('should name a class without the number the bundle adds to a name used twice', () => {
    const TokenError$1 = class extends Error {};
    Object.defineProperty(TokenError$1, 'name', { value: 'TokenError$1' });
    expect(summarize(new TokenError$1('no')).summary).toMatchObject({ is: 'object', name: 'TokenError' });
  });

  it('should read a response by its status and its headers, not by its body', () => {
    expect(summarize(new Response('{}', { status: 400, headers: { 'cache-control': 'no-store' } })).summary).toMatchObject({ is: 'object', name: 'Response', entries: [['status', 400], ['headers', { is: 'object', name: 'Headers', entries: expect.arrayContaining([['cache-control', 'no-store']]) }]] });
  });

  it('should say in words what has no members to show: a function, a date, bytes, a key, a promise', async () => {
    const key = await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    expect([summarize(function issue() {}).summary, summarize(new Date(0)).summary, summarize(new Uint8Array(32)).summary, summarize(key).summary, summarize(Promise.resolve(1)).summary]).toEqual([
      { is: 'other', text: 'ƒ issue()' },
      { is: 'other', text: 'Date(1970-01-01T00:00:00.000Z)' },
      { is: 'other', text: 'Uint8Array(32)' },
      { is: 'other', text: 'CryptoKey(secret, HMAC)' },
      { is: 'other', text: 'Promise' },
    ]);
  });

  it('should keep the first items of a long array and its whole length', () => {
    const summary = summarize(Array.from({ length: 40 }, (_, index) => index)).summary;
    expect(summary).toEqual({ is: 'array', items: Array.from({ length: 16 }, (_, index) => index), length: 40 });
  });

  it('should say how many members of a large object it left out', () => {
    const summary = summarize(Object.fromEntries(Array.from({ length: 20 }, (_, index) => [`k${index}`, index]))).summary;
    expect(summary).toMatchObject({ is: 'object', more: 4 });
  });

  it('should stop below the third level', () => {
    expect(summarize({ a: { b: { c: { d: 1 } } } }).summary).toEqual({ is: 'object', entries: [['a', { is: 'object', entries: [['b', { is: 'object', entries: [['c', { is: 'other', text: '{…}' }]] }]] }]] });
  });

  it('should not go round an object that holds itself', () => {
    const self: Record<string, unknown> = { name: 'self' };
    self.me = self;
    expect(summarize(self).summary).toEqual({ is: 'object', entries: [['name', 'self'], ['me', { is: 'other', text: '(itself)' }]] });
  });

  it('should go on past a member that throws when it is read', () => {
    const value = { ok: 1 };
    Object.defineProperty(value, 'broken', { enumerable: true, get: () => { throw new Error('no'); } });
    expect(summarize(value).summary).toEqual({ is: 'object', entries: [['ok', 1], ['broken', { is: 'other', text: '(throws when read)' }]] });
  });

  it('should count one part for the value and one for each item and member it keeps', () => {
    expect([summarize('x').parts, summarize({ a: 1, b: [1, 2] }).parts]).toEqual([1, 5]);
  });

  it('should stop keeping the parts of one value about its limit of eighty', () => {
    const wide = Object.fromEntries(Array.from({ length: 16 }, (_, index) => [`k${index}`, Array.from({ length: 6 }, () => ({ a: 1, b: 2, c: 3 }))]));
    expect(summarize(wide).parts).toBeLessThan(90);
  });
});
