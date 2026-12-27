import {
  assertHasRs256Key,
  assertKeyStrength,
  assertKidStrategyConsistent,
  type AcrResolver,
  type ClientKeyResolver,
  type ClientResolver,
  type ConsentResolver,
  type JwkSet,
  type SigningKey,
  type SigningKeyProvider,
  type TokenClientResolver,
} from './core';
import { createProviderConfig, type ProviderConfig } from './config';
import type { BaseProviderDependencies, ProviderDependencies } from './dependencies';
import { configuredLoginMethods, type LoginMethod } from './endpoints/login/login-method';
import type { LoginMethodView } from './endpoints/login/login-method-view';
import { passwordLogin } from './endpoints/login/password-login';
import { features } from './features/enabled';
import { applyContextOf, loginMethodsOf, loginMethodViewsOf } from './features/feature';
import type { LoginPolicy } from './login-policy';
import { createStoreResolvers } from './resolvers';
import type { ProviderSessionResolver } from './session';
import type { ProviderStores } from './store';

export interface OidcProviderOptions {
  config?: Partial<ProviderConfig>;
  signingKeyProvider: SigningKeyProvider;
  idTokenSigningKeyProvider?: SigningKeyProvider;
  userinfoSigningKeyProvider?: SigningKeyProvider;
  clientResolver?: ClientResolver;
  tokenClientResolver?: TokenClientResolver;
  clientKeyResolver?: ClientKeyResolver;
  outboundFetch?: typeof fetch;
  sessionResolver?: ProviderSessionResolver;
  consentResolver?: ConsentResolver;
  loginMethods?: readonly LoginMethod[];
  loginMethodViews?: readonly LoginMethodView[];
  loginPolicy?: LoginPolicy;
  acrResolver?: AcrResolver;
  jwksProvider?: () => Promise<JwkSet> | JwkSet;
}

export function validateSigningKeySet(
  keys: readonly SigningKey[],
  requireRs256 = false,
): void {
  // [^app.1]
  if (keys.length === 0) {
    throw new Error('Signing key set must contain at least one key');
  }
  assertKeyStrength(keys);
  assertKidStrategyConsistent(keys);
  if (requireRs256) {
    assertHasRs256Key(keys.map((key) => key.privateKey));
  }
}

export interface ProviderSigningKeys {
  signingKeys: SigningKey[];
  idTokenSigningKeys: SigningKey[];
  userinfoSigningKeys: SigningKey[];
}

export interface ProviderRuntime extends ProviderSigningKeys {
  stores: ProviderStores;
  clientResolver: ClientResolver;
  clientKeyResolver: ClientKeyResolver;
}

export async function loadSigningKeys(options: OidcProviderOptions): Promise<ProviderSigningKeys> {
  // [^app.3]
  const signingKeys = await options.signingKeyProvider.getSigningKeys();
  // [^app.4]
  const idProvider = options.idTokenSigningKeyProvider ?? options.signingKeyProvider;
  const idTokenSigningKeys = await idProvider.getSigningKeys();
  const uiProvider = options.userinfoSigningKeyProvider ?? options.signingKeyProvider;
  const userinfoSigningKeys = await uiProvider.getSigningKeys();
  validateSigningKeySet(signingKeys);
  validateSigningKeySet(idTokenSigningKeys, true);
  validateSigningKeySet(userinfoSigningKeys);
  return { signingKeys, idTokenSigningKeys, userinfoSigningKeys };
}

export async function createProviderDependencies(
  options: OidcProviderOptions,
  runtime: ProviderRuntime,
): Promise<ProviderDependencies> {
  const { stores, clientResolver } = runtime;
  const storeResolvers = createStoreResolvers(stores);

  const deps: BaseProviderDependencies = {
    signingKeys: runtime.signingKeys,
    idTokenSigningKeys: runtime.idTokenSigningKeys,
    userinfoSigningKeys: runtime.userinfoSigningKeys,

    config: createProviderConfig(options.config),
    clientResolver,
    tokenClientResolver: options.tokenClientResolver ?? (clientResolver as ClientResolver & TokenClientResolver),
    clientKeyResolver: runtime.clientKeyResolver,
    outboundFetch: options.outboundFetch,
    stores,
    transactionStore: stores.transactionStore,
    authCodeStore: stores.authCodeStore,
    accessTokenStore: stores.accessTokenStore,
    refreshTokenStore: stores.refreshTokenStore,
    authSessionStore: stores.authSessionStore,
    browserSessionStore: stores.browserSessionStore,
    userStore: stores.userStore,
    clientAssertionJtiStore: stores.clientAssertionJtiStore,
    authCodeResolver: storeResolvers.authorizationCodeResolver,
    accessTokenResolver: storeResolvers.accessTokenResolver,
    userClaimsResolver: storeResolvers.userClaimsResolver,
    refreshTokenResolver: storeResolvers.refreshTokenResolver,
    authenticationSessionResolver: storeResolvers.authenticationSessionResolver,

    loginMethods: loginMethodsFor(options),
    ...(options.loginPolicy ? { loginPolicy: options.loginPolicy } : {}),
    ...(options.acrResolver ? { acrResolver: options.acrResolver } : {}),
    jwksProvider: options.jwksProvider,
    sessionResolver: options.sessionResolver ?? storeResolvers.sessionResolver,
    consentResolver: options.consentResolver ?? storeResolvers.consentResolver,
  };

  // [^app.5]
  return applyContextOf(features, { deps, options, stores });
}

export function loginMethodsFor(options: Pick<OidcProviderOptions, 'loginMethods'>): readonly LoginMethod[] {
  return configuredLoginMethods([...(options.loginMethods ?? [passwordLogin]), ...loginMethodsOf(features)]);
}

export function loginMethodViewsFor(options: Pick<OidcProviderOptions, 'loginMethodViews'>): readonly LoginMethodView[] {
  // [^app.6]
  return [...(options.loginMethodViews ?? []), ...loginMethodViewsOf(features)];
}
