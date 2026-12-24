import type {
  PushedAuthorizationRecord,
  PushedAuthorizationRequestStore,
} from './store-contract.js';

export class InMemoryPushedAuthorizationRequestStore
  implements PushedAuthorizationRequestStore
{
  private records = new Map<string, PushedAuthorizationRecord>();

  private pending = new Set<string>();

  async save(record: PushedAuthorizationRecord): Promise<void> {
    this.evictExpired();
    this.records.set(record.requestUri, record);
  }

  async read(requestUri: string): Promise<PushedAuthorizationRecord | null> {
    const record = this.records.get(requestUri);
    if (record && record.expiresAt.getTime() > Date.now()) this.pending.add(requestUri);
    return record ?? null;
  }

  async consume(requestUri: string): Promise<PushedAuthorizationRecord | null> {
    const record = this.records.get(requestUri);
    this.records.delete(requestUri);
    this.pending.delete(requestUri);
    if (!record) {
      this.evictExpired();
      return null;
    }
    return record;
  }

  private evictExpired(): void {
    const now = Date.now();
    for (const [requestUri, record] of this.records) {
      if (record.expiresAt.getTime() + (this.pending.has(requestUri) ? 600_000 : 0) < now) {
        this.pending.delete(requestUri);
        this.records.delete(requestUri);
      }
    }
  }
}

const parStoreRegistry = globalThis as typeof globalThis & {
  __oidcPushedAuthorizationRequestStore?: PushedAuthorizationRequestStore;
};

export const parStore: PushedAuthorizationRequestStore =
  (parStoreRegistry.__oidcPushedAuthorizationRequestStore ??=
    new InMemoryPushedAuthorizationRequestStore());
