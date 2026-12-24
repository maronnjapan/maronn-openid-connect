export interface KvDatabase {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  setIfAbsent(key: string, value: string, ttlSeconds?: number): Promise<boolean>;
  delete(key: string): Promise<void>;
}

export async function readRecord<T>(db: KvDatabase, key: string): Promise<T | undefined> {
  const value = await db.get(key);
  return value === null ? undefined : (JSON.parse(value) as T);
}

export async function writeRecord(
  db: KvDatabase,
  key: string,
  record: unknown,
  ttlSeconds?: number,
): Promise<void> {
  await db.set(key, JSON.stringify(record), ttlSeconds);
}
