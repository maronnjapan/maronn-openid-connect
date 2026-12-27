import type {
  AccessTokenResolver,
  AcrResolver,
  AuthenticationSessionResolver,
  AuthorizationCodeResolver,
  ClientKeyResolver,
  ClientResolver,
  ConsentResolver,
  JwkSet,
  RefreshTokenResolver,
  SigningKey,
  TokenClientResolver,
  UserClaimsResolver,
} from './core/index.js';
import type { ProviderConfig } from './config.js';
import type { LoginMethod } from './endpoints/login/login-method.js';
import type { LoginPolicy } from './login-policy.js';
import type { GrantAwareConsentResolver } from './resolvers.js';
import type { ProviderSessionResolver } from './session.js';
import type {
  AccessTokenStorage,
  AuthSessionStorage,
  AuthorizationCodeStorage,
  BrowserSessionStorage,
  ClientAssertionJtiStorage,
  ProviderStores,
  RefreshTokenStorage,
  TransactionStorage,
  UserStorage,
} from './store.js';

export interface BaseProviderDependencies {
  config: ProviderConfig;
  signingKeys: SigningKey[];
  idTokenSigningKeys: SigningKey[];
  userinfoSigningKeys: SigningKey[];
  clientResolver: ClientResolver;
  tokenClientResolver: TokenClientResolver;
  clientKeyResolver: ClientKeyResolver;
  outboundFetch: typeof fetch | undefined;
  stores: ProviderStores;
  transactionStore: TransactionStorage;
  authCodeStore: AuthorizationCodeStorage;
  accessTokenStore: AccessTokenStorage;
  refreshTokenStore: RefreshTokenStorage;
  authSessionStore: AuthSessionStorage;
  browserSessionStore: BrowserSessionStorage;
  userStore: UserStorage;
  clientAssertionJtiStore: ClientAssertionJtiStorage;
  authCodeResolver: AuthorizationCodeResolver;
  accessTokenResolver: AccessTokenResolver;
  userClaimsResolver: UserClaimsResolver;
  refreshTokenResolver: RefreshTokenResolver;
  authenticationSessionResolver: AuthenticationSessionResolver;
  loginMethods: readonly LoginMethod[];
  loginPolicy?: LoginPolicy;
  acrResolver?: AcrResolver;
  jwksProvider: (() => Promise<JwkSet> | JwkSet) | undefined;
  sessionResolver: ProviderSessionResolver;
  consentResolver: ConsentResolver & Partial<Pick<GrantAwareConsentResolver, 'recordGrant'>>;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ProviderDependencies extends BaseProviderDependencies {}
