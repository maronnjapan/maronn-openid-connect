import type {
  AccessTokenInfo,
  AuthTransactionStore,
  AuthorizationCodeInfo,
  RefreshTokenInfo,
  UserClaims,
} from './core/index.js';
import type { ClientRegistration } from './config.js';
import type { CompletedLoginMethod } from './session.js';

export type Awaitable<T> = T | Promise<T>;

export interface AuthSessionInfo {
  subject: string;
  authTime: number;
  sessionId?: string;
}

export interface BrowserSessionInfo {
  subject: string;
  authTime: number;
  loginMethods?: readonly CompletedLoginMethod[];
}

export interface FederatedIdentity {
  provider: string;
  subject: string;
  claims: Omit<UserClaims, 'sub'>;
}

export interface UpstreamLogin {
  provider: string;
  transactionId: string;
  expiresAt: number;
}

export interface TransactionStorage extends AuthTransactionStore {
  recordTokenIssued?(transactionId: string): Awaitable<void>;
}

export interface AuthorizationCodeStorage {
  set(code: string, info: AuthorizationCodeInfo): Awaitable<void>;
  get(code: string): Awaitable<AuthorizationCodeInfo | undefined>;
  consume(code: string): Awaitable<void>;
  delete(code: string): Awaitable<void>;
}

export interface AccessTokenStorage {
  set(token: string, info: AccessTokenInfo): Awaitable<void>;
  get(token: string): Awaitable<AccessTokenInfo | undefined>;
  delete(token: string): Awaitable<void>;
  revokeByGrantId(grantId: string): Awaitable<void>;
  revoke(token: string): Awaitable<void>;
}

export interface RefreshTokenStorage {
  set(token: string, info: RefreshTokenInfo): Awaitable<void>;
  get(token: string): Awaitable<RefreshTokenInfo | undefined>;
  consume(token: string): Awaitable<void>;
  delete(token: string): Awaitable<void>;
  revokeByGrantId(grantId: string): Awaitable<void>;
  revoke(token: string): Awaitable<void>;
}

export interface AuthSessionStorage {
  set(transactionId: string, info: AuthSessionInfo): Awaitable<void>;
  get(transactionId: string): Awaitable<AuthSessionInfo | undefined>;
  delete(transactionId: string): Awaitable<void>;
}

export interface BrowserSessionStorage {
  set(sessionId: string, info: BrowserSessionInfo): Awaitable<void>;
  get(sessionId: string): Awaitable<BrowserSessionInfo | undefined>;
  addClient(sessionId: string, clientId: string): Awaitable<void>;
  listClients(sessionId: string): Awaitable<string[]>;
  delete(sessionId: string): Awaitable<void>;
}

export interface ConsentStorage {
  grant(subject: string, clientId: string, scopes: string[]): Awaitable<void>;
  hasConsent(subject: string, clientId: string, scopes: string[]): Awaitable<boolean>;
  recordGrant(subject: string, clientId: string, grantId: string): Awaitable<void>;
  revoke(subject: string, clientId: string): Awaitable<string[]>;
}

export interface UserStorage {
  authenticate(
    username: string,
    password: string,
  ): Awaitable<(UserClaims & { password: string }) | undefined>;
  getClaims(sub: string): Awaitable<UserClaims | undefined>;
  linkFederatedIdentity(identity: FederatedIdentity): Awaitable<UserClaims>;
}

export interface UpstreamLoginStorage {
  find(nonce: string): Awaitable<UpstreamLogin | undefined>;
  save(nonce: string, login: UpstreamLogin): Awaitable<void>;
  delete(nonce: string): Awaitable<void>;
}

export interface ClientAssertionJtiStorage {
  consume(key: string, expiresAt: number): Awaitable<boolean>;
}

export interface PushedAuthorizationRecord {
  requestUri: string;
  clientId: string;
  params: Record<string, string>;
  createdAt: Date;
  expiresAt: Date;
}

export interface PushedAuthorizationRequestStore {
  read?(requestUri: string): Promise<PushedAuthorizationRecord | null>;
  save(record: PushedAuthorizationRecord): Promise<void>;
  consume(requestUri: string): Promise<PushedAuthorizationRecord | null>;
}

export interface DynamicallyRegisteredClientStore {
  get(clientId: string): Promise<ClientRegistration | undefined>;
  save(registration: ClientRegistration): Promise<void>;
  count(): Promise<number>;
  delete(clientId: string): Promise<void>;
}

export interface ProviderStores {
  parStore?: PushedAuthorizationRequestStore;
  dynamicClientStore?: DynamicallyRegisteredClientStore;
  transactionStore: TransactionStorage;
  authCodeStore: AuthorizationCodeStorage;
  accessTokenStore: AccessTokenStorage;
  refreshTokenStore: RefreshTokenStorage;
  authSessionStore: AuthSessionStorage;
  browserSessionStore: BrowserSessionStorage;
  consentStore: ConsentStorage;
  userStore: UserStorage;
  upstreamLoginStore: UpstreamLoginStorage;
  clientAssertionJtiStore: ClientAssertionJtiStorage;
}
