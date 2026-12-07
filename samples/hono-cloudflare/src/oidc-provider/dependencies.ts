/**
 * The dependencies of the provider's steps: the settings, the signing keys of
 * each purpose, the stores and the resolvers built over them, and the values
 * the enabled features add.
 *
 * The edge assembles them (setRequestContext() of app.ts, for each request,
 * in Hono, Express and Fastify; dependencies() of provider.ts in Next.js), and
 * a handler passes the same object to every step it calls. A step names the part it reads with
 * `Pick<ProviderDependencies, ...>`, so the compiler checks what it takes, and
 * a test passes only that part.
 *
 * A feature adds the values of its own steps from its directory
 * (`declare module '../../dependencies.js'` in features/<id>/dependencies.ts)
 * and puts them in with its context hook (features/feature.ts), so removing
 * the feature removes them. The views of the screens are not here: they
 * render HTML, which the edge does.
 */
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
} from '@maronn-openid-connect/core';
import type { ProviderConfig } from './config.js';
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

/** The dependencies every provider has, whichever features it is generated with. */
export interface BaseProviderDependencies {
  /** The settings of the provider (config.ts), with the defaults of the enabled features. */
  config: ProviderConfig;
  /**
   * The general-purpose signing keys. The first one signs the access tokens
   * (JWT format) and every other JWT besides the ID Tokens and the UserInfo
   * responses; every key is published at the JWKS endpoint.
   */
  signingKeys: SigningKey[];
  /** The keys of the ID Tokens; the one of the alg the client registered signs (id_token_signed_response_alg). */
  idTokenSigningKeys: SigningKey[];
  /** The keys of the signed UserInfo responses (userinfo_signed_response_alg, OIDC Core 1.0 §5.3.2). */
  userinfoSigningKeys: SigningKey[];
  /** The registered clients. */
  clientResolver: ClientResolver;
  /** The clients of the token endpoint and the other endpoints that authenticate a client. */
  tokenClientResolver: TokenClientResolver;
  /**
   * The public keys the clients registered, by purpose. The endpoints call
   * getClientKeyResolver() (client-jwks-uri.ts) to add the keys of a
   * registered jwks_uri.
   */
  clientKeyResolver: ClientKeyResolver;
  /**
   * The fetch the OP sends its requests to URLs a client registered or sent
   * with (a jwks_uri, a request_uri); undefined uses globalThis.fetch.
   */
  outboundFetch?: typeof fetch;
  /** Every store of the request, on one database. */
  stores: ProviderStores;
  transactionStore: TransactionStorage;
  authCodeStore: AuthorizationCodeStorage;
  accessTokenStore: AccessTokenStorage;
  refreshTokenStore: RefreshTokenStorage;
  /** The login of each transaction, handed from the login step to the consent step. */
  authSessionStore: AuthSessionStorage;
  /** The browser (OP) sessions, by the session id of the session cookie. */
  browserSessionStore: BrowserSessionStorage;
  userStore: UserStorage;
  /** The jti values of the private_key_jwt client assertions the OP accepted (OIDC Core 1.0 §9). */
  clientAssertionJtiStore: ClientAssertionJtiStorage;
  authCodeResolver: AuthorizationCodeResolver;
  accessTokenResolver: AccessTokenResolver;
  userClaimsResolver: UserClaimsResolver;
  refreshTokenResolver: RefreshTokenResolver;
  /** The session an online refresh token is bound to, by its session id. */
  authenticationSessionResolver: AuthenticationSessionResolver;
  /**
   * The acr / amr of the tokens for the acr values the client requested.
   * Without it, the token endpoint puts the most preferred requested acr
   * value into the tokens.
   */
  acrResolver?: AcrResolver;
  /**
   * The keys id_token_hint is verified with (OIDC Core 1.0 §3.1.2.2). Without
   * it, the OP's own ID Token signing keys verify it.
   */
  jwksProvider?: () => Promise<JwkSet> | JwkSet;
  /**
   * The browser session of a request, for SSO, prompt=none and max_age (OIDC
   * Core 1.0 §3.1.2.1 / §3.1.2.3). It looks the session up by the values the
   * edge took out of the request (SessionRequestInput of session.ts), never by
   * the Request itself.
   */
  sessionResolver: ProviderSessionResolver;
  /**
   * The consent a user gave a client, which prompt=none confirms without UI
   * (OIDC Core 1.0 §3.1.2.1). The default one also records the grants issued
   * under a consent (recordGrant), so withdrawing it revokes their tokens.
   */
  consentResolver: ConsentResolver & Partial<Pick<GrantAwareConsentResolver, 'recordGrant'>>;
}

/**
 * The dependencies of the provider: those of every provider, and the ones the
 * enabled features add (`declare module` in features/<id>/dependencies.ts).
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ProviderDependencies extends BaseProviderDependencies {}
