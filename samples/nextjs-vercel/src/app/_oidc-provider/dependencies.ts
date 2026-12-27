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
} from './core';
import type { ProviderConfig } from './config';
import type { LoginMethod } from './endpoints/login/login-method';
import type { LoginPolicy } from './login-policy';
import type { GrantAwareConsentResolver } from './resolvers';
import type { ProviderSessionResolver } from './session';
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
} from './store';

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
