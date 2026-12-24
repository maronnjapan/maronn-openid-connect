import {
  TokenError,
  TokenErrorCode,
  type AuthTransactionStore,
  type UserClaims,
} from '../../core/index.js';
import type {
  AccessTokenStorage,
  AuthSessionStorage,
  AuthorizationCodeStorage,
  BrowserSessionStorage,
  ClientAssertionJtiStorage,
  ConsentStorage,
  ProviderStores,
  RefreshTokenStorage,
  UpstreamLoginStorage,
  UserStorage,
} from '../../store.js';
import { federatedIdentityKey, type MemoryDatabase } from './database.js';
import { verifyPassword } from './users.js';

export function createProviderStores(db: MemoryDatabase): ProviderStores {
  const transactionStore: AuthTransactionStore = {
    async get(key) {
      const entry = db.transactions.get(key);
      if (!entry) return null;
      if (Date.now() > entry.expiresAt) {
        db.transactions.delete(key);
        return null;
      }
      return entry.value;
    },
    async put(key, value, ttlSeconds) {
      db.transactions.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
    },
    async delete(key) {
      db.transactions.delete(key);
    },
  };

  const authCodeStore: AuthorizationCodeStorage = {
    set(code, info) {
      db.codes.set(code, { ...info });
    },
    get(code) {
      const entry = db.codes.get(code);
      if (!entry) return undefined;
      if (entry.expiresAt <= nowSeconds()) {
        db.codes.delete(code);
        return undefined;
      }
      return { ...entry };
    },
    consume(code) {
      const entry = db.codes.get(code);
      if (!entry || entry.used) {
        throw new TokenError(TokenErrorCode.InvalidGrant, 'Authorization code has already been used');
      }
      entry.used = true;
    },
    delete(code) {
      db.codes.delete(code);
    },
  };

  const accessTokenStore: AccessTokenStorage = {
    set(token, info) {
      db.accessTokens.set(token, { ...info });
    },
    get(token) {
      const entry = db.accessTokens.get(token);
      if (!entry) return undefined;
      if (entry.expiresAt <= nowSeconds()) {
        db.accessTokens.delete(token);
        return undefined;
      }
      return { ...entry };
    },
    delete(token) {
      db.accessTokens.delete(token);
    },
    revokeByGrantId(grantId) {
      for (const [token, info] of db.accessTokens) {
        if (info.grantId === grantId) db.accessTokens.delete(token);
      }
    },
    revoke(token) {
      db.accessTokens.delete(token);
    },
  };

  const refreshTokenStore: RefreshTokenStorage = {
    set(token, info) {
      db.refreshTokens.set(token, { ...info });
    },
    get(token) {
      const entry = db.refreshTokens.get(token);
      if (!entry) return undefined;
      if (entry.expiresAt <= nowSeconds()) {
        db.refreshTokens.delete(token);
        return undefined;
      }
      return { ...entry };
    },
    consume(token) {
      const entry = db.refreshTokens.get(token);
      if (!entry || entry.used) {
        throw new TokenError(TokenErrorCode.InvalidGrant, 'Refresh token has already been used');
      }
      entry.used = true;
    },
    delete(token) {
      db.refreshTokens.delete(token);
    },
    revokeByGrantId(grantId) {
      for (const [token, info] of db.refreshTokens) {
        if (info.grantId === grantId) db.refreshTokens.delete(token);
      }
    },
    revoke(token) {
      db.refreshTokens.delete(token);
    },
  };

  const authSessionStore: AuthSessionStorage = {
    set(transactionId, info) {
      db.authSessions.set(transactionId, { ...info });
    },
    get(transactionId) {
      const entry = db.authSessions.get(transactionId);
      return entry ? { ...entry } : undefined;
    },
    delete(transactionId) {
      db.authSessions.delete(transactionId);
    },
  };

  const browserSessionStore: BrowserSessionStorage = {
    set(sessionId, info) {
      db.browserSessions.set(sessionId, { ...info });
    },
    get(sessionId) {
      const entry = db.browserSessions.get(sessionId);
      return entry ? { ...entry } : undefined;
    },
    addClient(sessionId, clientId) {
      const clients = db.browserSessionClients.get(sessionId) ?? new Set<string>();
      clients.add(clientId);
      db.browserSessionClients.set(sessionId, clients);
    },
    listClients(sessionId) {
      return [...(db.browserSessionClients.get(sessionId) ?? [])];
    },
    delete(sessionId) {
      db.browserSessions.delete(sessionId);
      db.browserSessionClients.delete(sessionId);
    },
  };

  const consentStore: ConsentStorage = {
    grant(subject, clientId, scopes) {
      const granted = entryOf(db.consentScopes, subject, clientId);
      for (const scope of scopes) granted.add(scope);
    },
    hasConsent(subject, clientId, scopes) {
      const granted = db.consentScopes.get(subject)?.get(clientId);
      if (!granted || scopes.length === 0) return false;
      return scopes.every((scope) => granted.has(scope));
    },
    recordGrant(subject, clientId, grantId) {
      entryOf(db.consentGrants, subject, clientId).add(grantId);
    },
    revoke(subject, clientId) {
      const grantIds = [...(db.consentGrants.get(subject)?.get(clientId) ?? [])];
      db.consentScopes.get(subject)?.delete(clientId);
      db.consentGrants.get(subject)?.delete(clientId);
      return grantIds;
    },
  };

  const userStore: UserStorage = {
    async authenticate(username, password) {
      const user = db.users.get(username);
      const passwordHash = user?.passwordHash ?? null;
      if (!(await verifyPassword(password, passwordHash)) || !user || passwordHash === null) {
        return undefined;
      }
      return { ...user.claims, password: passwordHash };
    },
    getClaims(sub) {
      const user = db.users.get(sub);
      return user ? { ...user.claims } : undefined;
    },
    linkFederatedIdentity(identity) {
      const key = federatedIdentityKey(identity.provider, identity.subject);
      const sub = db.federatedIdentities.get(key) ?? crypto.randomUUID();
      db.federatedIdentities.set(key, sub);
      const claims: UserClaims = { ...identity.claims, sub };
      db.users.set(sub, { ...db.users.get(sub), claims });
      return { ...claims };
    },
  };

  const upstreamLoginStore: UpstreamLoginStorage = {
    find(nonce) {
      const login = db.upstreamLogins.get(nonce);
      if (!login) return undefined;
      if (login.expiresAt <= Date.now()) {
        db.upstreamLogins.delete(nonce);
        return undefined;
      }
      return { ...login };
    },
    save(nonce, login) {
      for (const [other, pending] of db.upstreamLogins) {
        if (pending.transactionId === login.transactionId) db.upstreamLogins.delete(other);
      }
      db.upstreamLogins.set(nonce, { ...login });
    },
    delete(nonce) {
      db.upstreamLogins.delete(nonce);
    },
  };

  // [^db.memory.stores.1]
  const clientAssertionJtiStore: ClientAssertionJtiStorage = {
    consume(key, expiresAt) {
      const now = nowSeconds();
      const remembered = db.clientAssertionJtis.get(key);
      if (remembered !== undefined && remembered > now) return false;
      for (const [other, otherExpiresAt] of db.clientAssertionJtis) {
        if (otherExpiresAt <= now) db.clientAssertionJtis.delete(other);
      }
      db.clientAssertionJtis.set(key, expiresAt);
      return true;
    },
  };

  return {
    transactionStore,
    authCodeStore,
    accessTokenStore,
    refreshTokenStore,
    authSessionStore,
    browserSessionStore,
    consentStore,
    userStore,
    upstreamLoginStore,
    clientAssertionJtiStore,
  };
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function entryOf(
  map: Map<string, Map<string, Set<string>>>,
  subject: string,
  clientId: string,
): Set<string> {
  let byClient = map.get(subject);
  if (!byClient) {
    byClient = new Map();
    map.set(subject, byClient);
  }
  let values = byClient.get(clientId);
  if (!values) {
    values = new Set();
    byClient.set(clientId, values);
  }
  return values;
}
