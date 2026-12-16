import { createSqliteDatabase } from '../../../test-support/databases.js';
import { createProviderStores } from '../../db/sql/stores.js';
import { pendingRequestContext } from './pending.js';
import { transactionOf } from '../../../test-support/authorize.js';
import { providerDependencies } from '../../../test-support/context.js';
import type { PushedAuthorizationRecord } from './store-contract.js';
import { describe, expect, it, vi } from 'vitest';
import { InMemoryPushedAuthorizationRequestStore, parStore, persistentParStore } from './store.js';

function record(requestUri: string, expiresInMs: number): PushedAuthorizationRecord {
  const createdAt = new Date();
  return {
    requestUri,
    clientId: 'client-1',
    params: { client_id: 'client-1', scope: 'openid' },
    createdAt,
    expiresAt: new Date(createdAt.getTime() + expiresInMs),
  };
}

describe('InMemoryPushedAuthorizationRequestStore', () => {
  it('should allow a pending request to be opened twice but finish only once', async () => {
    const store = new InMemoryPushedAuthorizationRequestStore();
    const uri = 'urn:ietf:params:oauth:request_uri:pending';
    await store.save(record(uri, 60_000));
    const { deps } = await providerDependencies();
    for (const id of ['first', 'second']) {
      const context = pendingRequestContext(store, deps.transactionStore);
      expect((await context.parStore.read?.(uri))?.clientId).toBe('client-1');
      await context.transactionStore.put(id, transactionOf({ clientId: 'client-1' }), 600);
    }
    const results = await Promise.allSettled(['first', 'second'].map(id =>
      pendingRequestContext(store, deps.transactionStore).transactionStore.delete(id)));
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(await store.read(uri)).toBeNull();
  });

  describe('consume', () => {
    it('should return the saved record on the first consume', async () => {
      const store = new InMemoryPushedAuthorizationRequestStore();
      const saved = record('urn:ietf:params:oauth:request_uri:first', 60_000);
      await store.save(saved);

      expect(await store.consume('urn:ietf:params:oauth:request_uri:first')).toEqual(saved);
    });

    // RFC 9126 §7.3: a request_uri is single use.
    it('should return null when the same request_uri is consumed again', async () => {
      const store = new InMemoryPushedAuthorizationRequestStore();
      await store.save(record('urn:ietf:params:oauth:request_uri:once', 60_000));
      await store.consume('urn:ietf:params:oauth:request_uri:once');

      expect(await store.consume('urn:ietf:params:oauth:request_uri:once')).toBeNull();
    });

    it('should return null for a request_uri that was never saved', async () => {
      const store = new InMemoryPushedAuthorizationRequestStore();

      expect(await store.consume('urn:ietf:params:oauth:request_uri:unknown')).toBeNull();
    });
  });

  // RFC 9126 §7.3: expired entries must not pile up.
  describe('Eviction', () => {
    it('should drop expired records when a lookup misses', async () => {
      const store = new InMemoryPushedAuthorizationRequestStore();
      await store.save(record('urn:ietf:params:oauth:request_uri:expired', -1000));

      await store.consume('urn:ietf:params:oauth:request_uri:unknown');

      expect(await store.consume('urn:ietf:params:oauth:request_uri:expired')).toBeNull();
    });

    it('should keep unexpired records when a lookup misses', async () => {
      const store = new InMemoryPushedAuthorizationRequestStore();
      const live = record('urn:ietf:params:oauth:request_uri:live', 60_000);
      await store.save(live);

      await store.consume('urn:ietf:params:oauth:request_uri:unknown');

      expect(await store.consume('urn:ietf:params:oauth:request_uri:live')).toEqual(live);
    });
  });
});

describe('parStore', () => {
  it('should be the same store when the module is loaded again', async () => {
    vi.resetModules();

    const reloaded = await import('./store.js');

    expect(reloaded.parStore).toBe(parStore);
  });
});

describe('persistentParStore', () => {
  it('should restore dates after opening another store and allow only one completion', async () => {
    const db = createSqliteDatabase();
    const open = () => persistentParStore(createProviderStores(db).featureRecords!);
    const saved = record('urn:ietf:params:oauth:request_uri:persisted', 60_000);
    await open().save(saved);
    expect(await open().read!(saved.requestUri)).toEqual(saved);
    const results = await Promise.all([open().consume(saved.requestUri), open().consume(saved.requestUri)]);
    expect(results.filter(Boolean)).toEqual([saved]);
    expect(await open().read!(saved.requestUri)).toBeNull();
  });
});
