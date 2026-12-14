import { generateRandomString } from '@maronn-openid-connect/core';
import type { Context, Fapi2Store } from './types.js';
import { digest } from './jose.js';

/** 期限の比較と NumericDate に同じ秒単位の時刻を使う。 */
export function now(): number {
  return Math.floor(Date.now() / 1000);
}

/** 単一プロセスの検証用ストアを作る。読み出しと削除の間に await を挟まない。 */
export function createFapi2MemoryStore(): Fapi2Store {
  const entries = new Map<string, { value: string; expiresAt: number }>();
  let nextCleanup = 0;
  function read(key: string, consume: boolean) {
    const entry = entries.get(key);
    if (consume) entries.delete(key);
    return entry && entry.expiresAt > now() ? entry.value : undefined;
  }
  return {
    async add(key, value, expiresAt) {
      const time = now();
      if (time >= nextCleanup) {
        for (const [id, entry] of entries) {
          if (entry.expiresAt <= time) entries.delete(id);
        }
        nextCleanup = time + 60;
      }
      if (read(key, false) !== undefined) return false;
      entries.set(key, { value, expiresAt });
      return true;
    },
    async get(key) { return read(key, false); },
    async take(key) { return read(key, true); },
  };
}

type Credential = 'par' | 'code' | 'access' | 'refresh';
type Kind = Credential | 'proof' | 'assertion' | 'family';
export const codeLifetime = 60;
export const refreshLifetime = 86400;
export const accessLifetime = 300;

/** issuer と用途で名前空間を分け、秘密値をストアのキーに露出させない。 */
async function storeKey(ctx: Context, kind: Kind, value: string): Promise<string> {
  return kind + ':' + await digest(JSON.stringify([ctx.issuer, kind, value]));
}

/** JTI の初回だけを受け付け、再送が成立し得る期間を通して記録する。 */
export async function firstUse(ctx: Context, kind: 'proof' | 'assertion', owner: string, jti: string, exp: number): Promise<boolean> {
  const key = await storeKey(ctx, kind, JSON.stringify([owner, jti]));
  return ctx.store.add(key, '1', exp);
}

/** RFC 9126 の参照値やトークンを 256 ビットの乱数で発行する。 */
export async function issue(ctx: Context, kind: Credential, data: object, expiresAt: number): Promise<string> {
  const value = (kind === 'par' ? 'urn:ietf:params:oauth:request_uri:' : '') + generateRandomString(32);
  const added = await ctx.store.add(await storeKey(ctx, kind, value), JSON.stringify({ data, expiresAt }), expiresAt);
  if (!added) throw new Error('Cannot allocate credential');
  return value;
}

/** ストアの TTL 削除が遅れても期限切れを受け付けない。 */
export async function lookup<T>(ctx: Context, kind: Credential, value: string, consume = false): Promise<T | undefined> {
  const key = await storeKey(ctx, kind, value);
  const raw = await (consume ? ctx.store.take(key) : ctx.store.get(key));
  if (!raw) return;
  const record = JSON.parse(raw);
  if (!(record.expiresAt > now())) return;
  const family = record.data.family;
  if (family && await ctx.store.get(family) !== 'active') return;
  return record.data as T;
}

/** クライアントが異なれば他者のトークンを失効させられないよう、コードと両方で引く。 */
export async function familyKey(ctx: Context, clientId: string, code: string): Promise<string> {
  return storeKey(ctx, 'family', JSON.stringify([clientId, code]));
}

/** コードを渡す前に有効な認可を記録し、再使用時の失効と交換処理が競合しても有効に戻さない。 */
export async function registerFamily(ctx: Context, clientId: string, code: string): Promise<void> {
  const key = await familyKey(ctx, clientId, code);
  const added = await ctx.store.add(key, 'active', now() + codeLifetime + refreshLifetime + accessLifetime);
  if (!added) throw new Error('Cannot allocate grant');
}
