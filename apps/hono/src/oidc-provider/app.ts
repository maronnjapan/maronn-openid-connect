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
} from './core/index.js';
import { createProviderConfig, type ProviderConfig } from './config.js';
import type { CorsOrigins } from './cors.js';
import type { BaseProviderDependencies, ProviderDependencies } from './dependencies.js';
import type { ProviderEdge, ProviderStoresFactory, SessionRequestInputOption } from './edge.js';
import {
  createClientKeyResolver,
  createClientResolver,
  createDatabase,
  createProviderStores,
} from './db/index.js';
import { authorizeRoute } from './endpoints/authorize/page.js';
import { consentRoute } from './endpoints/consent/page.js';
import { discoveryRoute } from './endpoints/discovery/pipeline.js';
import { jwksRoute } from './endpoints/jwks/pipeline.js';
import { configuredLoginMethods, type LoginMethod } from './endpoints/login/login-method.js';
import type { LoginMethodView } from './endpoints/login/login-method-view.js';
import { loginRoute } from './endpoints/login/page.js';
import { passwordLogin } from './endpoints/login/password-login.js';
import { serveRoute } from './endpoints/serve.js';
import { tokenRoute } from './endpoints/token/pipeline.js';
import { userinfoRoute } from './endpoints/userinfo/pipeline.js';
import { features } from './features/enabled.js';
import { applyContextOf, loginMethodsOf, loginMethodViewsOf, routesOf } from './features/feature.js';
import type { ProviderRequest, ProviderResponse } from './http.js';
import type { LoginPolicy } from './login-policy.js';
import type { ScreenRoute } from './pages/screen.js';
import { createStoreResolvers } from './resolvers.js';
import type { ProviderSessionResolver } from './session.js';
import type { ProviderStores } from './store.js';
import { createViews, type Views } from './views.js';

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
  customSessionRequestInputOf?: ProviderEdge['customSessionRequestInputOf'];
  consentResolver?: ConsentResolver;
  storage?: ProviderStores | ProviderStoresFactory;
  loginMethods?: readonly LoginMethod[];
  loginMethodViews?: readonly LoginMethodView[];
  loginPolicy?: LoginPolicy;
  acrResolver?: AcrResolver;
  jwksProvider?: () => Promise<JwkSet> | JwkSet;
  corsOrigins?: CorsOrigins;
  views?: Partial<Views>;
}

export type OidcProviderAppOptions = OidcProviderOptions & SessionRequestInputOption;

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

const baseRoutes: readonly ScreenRoute[] = [
  authorizeRoute,
  tokenRoute,
  userinfoRoute,
  jwksRoute,
  discoveryRoute,
  loginRoute,
  consentRoute,
];

export interface Provider {
  readonly routes: readonly ScreenRoute[];
  handle(route: ScreenRoute, request: ProviderRequest): Promise<ProviderResponse>;
}

export function createProvider(options: OidcProviderAppOptions): Provider {
  const edge = createProviderEdge(options);
  // [^app.2]
  const views = createViews(options.views);
  const loginMethodViews = loginMethodViewsFor(options);
  return {
    routes: [...baseRoutes, ...routesOf(features)],
    handle: (route, request) =>
      serveRoute(route, request, {
        corsOrigins: options.corsOrigins ?? '*',
        inputOf: async () => {
          const deps = await dependenciesFor(options, request);
          return deps && { request, deps, edge, views, loginMethodViews };
        },
      }),
  };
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

export function createProviderEdge(options: Pick<OidcProviderOptions, 'customSessionRequestInputOf'>): ProviderEdge {
  return { customSessionRequestInputOf: options.customSessionRequestInputOf ?? emptySessionRequestInput };
}

function emptySessionRequestInput(): ReturnType<ProviderEdge['customSessionRequestInputOf']> {
  return {} as ReturnType<ProviderEdge['customSessionRequestInputOf']>;
}

async function dependenciesFor(
  options: OidcProviderOptions,
  request: ProviderRequest,
): Promise<ProviderDependencies | undefined> {
  let signingKeys: ProviderSigningKeys;
  try {
    signingKeys = await loadSigningKeys(options);
  } catch {
    return undefined;
  }
  const stores = await resolveProviderStores(options.storage, request);
  return createProviderDependencies(options, {
    ...signingKeys,
    stores,
    clientResolver: options.clientResolver ?? createClientResolver(createDatabase(request)),
    clientKeyResolver: options.clientKeyResolver ?? createClientKeyResolver(createDatabase(request)),
  });
}

async function resolveProviderStores(
  storage: OidcProviderOptions['storage'],
  request: ProviderRequest,
): Promise<ProviderStores> {
  if (!storage) return createProviderStores(createDatabase(request));
  return typeof storage === 'function' ? storage(request) : storage;
}
