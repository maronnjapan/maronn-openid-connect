import {
  createClientKeyResolver as createKeyResolver,
  hashClientSecret,
  type ClientKeyResolver,
  type ClientResolver,
  type TokenClientResolver,
} from '../../core/index.js';
import { assertClientJwksUriRegistration } from '../../client-jwks-uri.js';
import type { ClientRegistration, RegisteredClient } from '../../config.js';
import type { MemoryDatabase } from './database.js';

export function createClientResolver(db: MemoryDatabase): ClientResolver & TokenClientResolver {
  return {
    async findClient(clientId: string): Promise<RegisteredClient | null> {
      const registration = db.clients.get(clientId);
      if (!registration) return null;
      const { keys: _keys, ...client } = registration;
      return { ...client };
    },
  };
}

export function createClientKeyResolver(db: MemoryDatabase): ClientKeyResolver {
  return createKeyResolver((clientId) => db.clients.get(clientId)?.keys);
}

export async function registerClient(db: MemoryDatabase, client: ClientRegistration): Promise<void> {
  assertClientJwksUriRegistration(client);
  const { clientSecret, ...registration } = client;
  db.clients.set(client.clientId, {
    ...registration,
    ...(clientSecret === undefined ? {} : { clientSecretHash: await hashClientSecret(clientSecret) }),
  });
}
