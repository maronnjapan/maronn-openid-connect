export const CIBA_GRANT_TYPE = 'urn:openid:params:grant-type:ciba';

export type CibaStatus = 'pending' | 'approved' | 'denied';

export interface CibaAuthenticationRequestRecord {
  authReqId: string;
  clientId: string;
  subject: string;
  scope: string[];
  bindingMessage?: string;
  acrValues?: string;
  status: CibaStatus;
  createdAt: Date;
  expiresAt: Date;
  interval: number;
  lastPolledAt: Date | null;
  csrfToken: string | null;
  authTime?: number;
  amr?: string[];
  approvedScope?: string[];
  grantId?: string;
}

export interface CibaAuthenticationRequestStore {
  save(record: CibaAuthenticationRequestRecord): Promise<void>;
  findByAuthReqId(authReqId: string): Promise<CibaAuthenticationRequestRecord | null>;
  listPendingBySubject(subject: string): Promise<CibaAuthenticationRequestRecord[]>;
  update(record: CibaAuthenticationRequestRecord): Promise<void>;
  delete(authReqId: string): Promise<void>;
  consume(authReqId: string): Promise<CibaAuthenticationRequestRecord | null>;
}

export function createInMemoryCibaAuthenticationRequestStore(): CibaAuthenticationRequestStore {
  const records = new Map<string, CibaAuthenticationRequestRecord>();
  // [^ciba.request-store.1]
  const evictionGraceMs = 600 * 1000;
  const evictExpired = (): void => {
    const cutoff = Date.now() - evictionGraceMs;
    for (const [authReqId, record] of records) {
      if (record.expiresAt.getTime() < cutoff) {
        records.delete(authReqId);
      }
    }
  };
  return {
    async save(record: CibaAuthenticationRequestRecord): Promise<void> {
      evictExpired();
      records.set(record.authReqId, record);
    },
    async findByAuthReqId(authReqId: string): Promise<CibaAuthenticationRequestRecord | null> {
      return records.get(authReqId) ?? null;
    },
    async listPendingBySubject(subject: string): Promise<CibaAuthenticationRequestRecord[]> {
      const now = Date.now();
      const pending: CibaAuthenticationRequestRecord[] = [];
      for (const record of records.values()) {
        if (
          record.subject === subject &&
          record.status === 'pending' &&
          record.expiresAt.getTime() > now
        ) {
          pending.push(record);
        }
      }
      return pending;
    },
    async update(record: CibaAuthenticationRequestRecord): Promise<void> {
      records.set(record.authReqId, record);
    },
    async delete(authReqId: string): Promise<void> {
      records.delete(authReqId);
    },
    async consume(authReqId: string): Promise<CibaAuthenticationRequestRecord | null> {
      const record = records.get(authReqId) ?? null;
      records.delete(authReqId);
      return record;
    },
  };
}
