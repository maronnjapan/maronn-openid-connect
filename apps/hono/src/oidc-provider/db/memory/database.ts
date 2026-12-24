import type {
  AccessTokenInfo,
  AuthTransaction,
  AuthorizationCodeInfo,
  RefreshTokenInfo,
  UserClaims,
} from '../../core/index.js';
import type { ClientRegistration } from '../../config.js';
import type { AuthSessionInfo, BrowserSessionInfo, UpstreamLogin } from '../../store.js';

export interface MemoryDatabase {
  transactions: Map<string, { value: AuthTransaction; expiresAt: number }>;
  codes: Map<string, AuthorizationCodeInfo>;
  accessTokens: Map<string, AccessTokenInfo>;
  refreshTokens: Map<string, RefreshTokenInfo>;
  authSessions: Map<string, AuthSessionInfo>;
  browserSessions: Map<string, BrowserSessionInfo>;
  browserSessionClients: Map<string, Set<string>>;
  consentScopes: Map<string, Map<string, Set<string>>>;
  consentGrants: Map<string, Map<string, Set<string>>>;
  users: Map<string, { claims: UserClaims; passwordHash?: string }>;
  federatedIdentities: Map<string, string>;
  upstreamLogins: Map<string, UpstreamLogin>;
  clientAssertionJtis: Map<string, number>;
  clients: Map<string, ClientRegistration>;
}

export function federatedIdentityKey(provider: string, subject: string): string {
  return JSON.stringify([provider, subject]);
}

export function createEmptyDatabase(): MemoryDatabase {
  return {
    transactions: new Map(),
    codes: new Map(),
    accessTokens: new Map(),
    refreshTokens: new Map(),
    authSessions: new Map(),
    browserSessions: new Map(),
    browserSessionClients: new Map(),
    consentScopes: new Map(),
    consentGrants: new Map(),
    users: new Map(),
    federatedIdentities: new Map(),
    upstreamLogins: new Map(),
    clientAssertionJtis: new Map(),
    clients: new Map(),
  };
}

const registry = globalThis as typeof globalThis & { __oidcMemoryDatabase?: MemoryDatabase };

export function createDatabase(_request?: unknown): MemoryDatabase {
  return (registry.__oidcMemoryDatabase ??= createEmptyDatabase());
}
