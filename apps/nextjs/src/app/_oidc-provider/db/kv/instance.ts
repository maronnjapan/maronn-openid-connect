import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { KvDatabase } from './database';

const registry = globalThis as typeof globalThis & { __oidcKvDatabase?: KvDatabase };

export function createDatabase(): KvDatabase {
  return (registry.__oidcKvDatabase ??= openDatabase());
}

function openDatabase(): KvDatabase {
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (redisUrl && redisToken) {
    return openUpstash(redisUrl, redisToken);
  }
  if (process.env.VERCEL) {
    throw new Error('UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required on Vercel');
  }
  return openSqlite(process.env.OIDC_SQLITE_PATH ?? '.data/oidc.sqlite');
}

function openUpstash(url: string, token: string): KvDatabase {
  const run = async (command: Array<string | number>): Promise<unknown> => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify(command),
    });
    const body = (await response.json()) as { result?: unknown; error?: string };
    if (!response.ok || body.error !== undefined) {
      throw new Error('Upstash: ' + (body.error ?? 'HTTP ' + response.status));
    }
    return body.result;
  };
  const expiry = (ttlSeconds?: number) => (ttlSeconds === undefined ? [] : ['EX', ttlSeconds]);
  return {
    get: async (key) => (await run(['GET', key])) as string | null,
    set: async (key, value, ttlSeconds) => {
      await run(['SET', key, value, ...expiry(ttlSeconds)]);
    },
    setIfAbsent: async (key, value, ttlSeconds) =>
      (await run(['SET', key, value, 'NX', ...expiry(ttlSeconds)])) === 'OK',
    delete: async (key) => {
      await run(['DEL', key]);
    },
  };
}

function openSqlite(path: string): KvDatabase {
  if (path !== ':memory:') {
    mkdirSync(dirname(resolve(path)), { recursive: true });
  }
  const sqlite = new DatabaseSync(path === ':memory:' ? path : resolve(path));
  // [^nextjs.db.kv.instance.1]
  sqlite.exec('PRAGMA busy_timeout = 5000');
  sqlite.exec('PRAGMA journal_mode = WAL');
  // [^nextjs.db.kv.instance.2]
  sqlite.exec('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires_at INTEGER)');
  const expiresAt = (ttlSeconds?: number) => (ttlSeconds === undefined ? null : Date.now() + ttlSeconds * 1000);
  const select = sqlite.prepare('SELECT value FROM kv WHERE key = ? AND (expires_at IS NULL OR expires_at > ?)');
  const upsert = sqlite.prepare(
    'INSERT INTO kv (key, value, expires_at) VALUES (?, ?, ?) ' +
      'ON CONFLICT (key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at',
  );
  // [^nextjs.db.kv.instance.3]
  const insertIfAbsent = sqlite.prepare(
    'INSERT INTO kv (key, value, expires_at) VALUES (?, ?, ?) ' +
      'ON CONFLICT (key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at ' +
      'WHERE kv.expires_at IS NOT NULL AND kv.expires_at <= ?',
  );
  const remove = sqlite.prepare('DELETE FROM kv WHERE key = ?');
  return {
    get: async (key) => (select.get(key, Date.now()) as { value: string } | undefined)?.value ?? null,
    set: async (key, value, ttlSeconds) => {
      upsert.run(key, value, expiresAt(ttlSeconds));
    },
    setIfAbsent: async (key, value, ttlSeconds) =>
      Number(insertIfAbsent.run(key, value, expiresAt(ttlSeconds), Date.now()).changes) === 1,
    delete: async (key) => {
      remove.run(key);
    },
  };
}
