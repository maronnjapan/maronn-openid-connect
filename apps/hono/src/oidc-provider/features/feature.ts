import type { OidcProviderOptions } from '../app.js';
import type { ProviderConfig } from '../config.js';
import type { BaseProviderDependencies, ProviderDependencies } from '../dependencies.js';
import type { AuthorizationResponseModeHandler } from '../endpoints/authorize/response-mode.js';
import type { AuthorizationResponseTypeHandler } from '../endpoints/authorize/response-type.js';
import type { LoginMethod } from '../endpoints/login/login-method.js';
import type { LoginMethodView } from '../endpoints/login/login-method-view.js';
import type { ScreenRoute } from '../pages/screen.js';
import type { ProviderStores } from '../store.js';

export interface FeatureContextInput {
  deps: BaseProviderDependencies;
  options: OidcProviderOptions;
  stores: ProviderStores;
}

export type FeatureContext =
  | Readonly<Partial<ProviderDependencies>>
  | ((input: FeatureContextInput) => Partial<ProviderDependencies> | Promise<Partial<ProviderDependencies>>);

export interface SessionAuthorizationResponseInput {
  clientId: string;
  redirectUri: string;
  sessionId: string;
}

export interface AuthorizationResponseExtras {
  parameters: Record<string, string>;
  cookies: string[];
}

export type SessionEndedDependencies = Pick<
  ProviderDependencies,
  'config' | 'clientResolver' | 'idTokenSigningKeys' | 'outboundFetch'
>;

export interface SessionEndedInput {
  sessionId: string;
  sid: string;
  subject: string;
  clientIds: readonly string[];
}

export interface SessionEndedResult {
  cookies?: string[];
  frontchannelLogoutUris?: string[];
}

export interface Feature {
  readonly id: string;
  readonly routes?: readonly ScreenRoute[];
  readonly discovery?: (issuer: string, config: ProviderConfig) => Record<string, unknown>;
  readonly context?: FeatureContext;
  readonly config?: Partial<ProviderConfig>;
  readonly token?: {
    readonly grants?: readonly string[];
  };
  readonly authorize?: {
    readonly responseModes?: readonly AuthorizationResponseModeHandler[];
    readonly responseTypes?: readonly AuthorizationResponseTypeHandler[];
  };
  readonly loginMethods?: readonly LoginMethod[];
  readonly loginMethodViews?: readonly LoginMethodView[];
  readonly cors?: {
    readonly allowHeaders?: readonly string[];
    readonly exposeHeaders?: readonly string[];
  };
  readonly session?: {
    readonly identifiesSessions?: boolean;
    readonly authorizationResponse?: (input: SessionAuthorizationResponseInput) => Promise<Partial<AuthorizationResponseExtras>>;
    readonly ended?: (deps: SessionEndedDependencies, input: SessionEndedInput) => Promise<SessionEndedResult>;
  };
}

export function defineFeature<const F extends Feature>(feature: F): F {
  return feature;
}

export function routesOf(features: readonly Feature[]): ScreenRoute[] {
  return features.flatMap((feature) => feature.routes ?? []);
}

export function discoveryOf(
  features: readonly Feature[],
  metadata: Record<string, unknown>,
  issuer: string,
  config: ProviderConfig,
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...metadata };
  for (const feature of features) {
    for (const [name, value] of Object.entries(feature.discovery?.(issuer, config) ?? {})) {
      const current = merged[name];
      merged[name] = Array.isArray(current) && Array.isArray(value)
        ? [...new Set([...current, ...value])]
        : value;
    }
  }
  return merged;
}

export async function applyContextOf(
  features: readonly Feature[],
  input: FeatureContextInput,
): Promise<ProviderDependencies> {
  let deps: BaseProviderDependencies = input.deps;
  for (const feature of features) {
    const context = feature.context;
    if (context === undefined) continue;
    const values = typeof context === 'function' ? await context({ ...input, deps }) : context;
    deps = { ...deps, ...values };
  }
  return deps as ProviderDependencies;
}

export function configOf(features: readonly Feature[]): Partial<ProviderConfig> {
  return Object.assign({}, ...features.map((feature) => feature.config ?? {}));
}

export function tokenGrantsOf(features: readonly Feature[]): string[] {
  // [^feature.1]
  return [...new Set(features.flatMap((feature) => feature.token?.grants ?? []))];
}

export function responseModesOf(features: readonly Feature[]): AuthorizationResponseModeHandler[] {
  return features.flatMap((feature) => feature.authorize?.responseModes ?? []);
}

export function responseTypesOf(features: readonly Feature[]): AuthorizationResponseTypeHandler[] {
  return features.flatMap((feature) => feature.authorize?.responseTypes ?? []);
}

export function corsHeadersOf(features: readonly Feature[]): { allowHeaders: string[]; exposeHeaders: string[] } {
  return {
    allowHeaders: [...new Set(features.flatMap((feature) => feature.cors?.allowHeaders ?? []))],
    exposeHeaders: [...new Set(features.flatMap((feature) => feature.cors?.exposeHeaders ?? []))],
  };
}

export function loginMethodsOf(features: readonly Feature[]): LoginMethod[] {
  return features.flatMap((feature) => feature.loginMethods ?? []);
}

export function loginMethodViewsOf(features: readonly Feature[]): LoginMethodView[] {
  return features.flatMap((feature) => feature.loginMethodViews ?? []);
}

export function identifiesSessionsOf(features: readonly Feature[]): boolean {
  return features.some((feature) => feature.session?.identifiesSessions === true);
}

export async function authorizationResponseExtrasOf(
  features: readonly Feature[],
  input: SessionAuthorizationResponseInput,
): Promise<AuthorizationResponseExtras> {
  const parameters: Record<string, string> = {};
  const cookies: string[] = [];
  for (const feature of features) {
    const authorizationResponse = feature.session?.authorizationResponse;
    if (authorizationResponse === undefined) continue;
    const extras = await authorizationResponse(input);
    Object.assign(parameters, extras.parameters);
    cookies.push(...(extras.cookies ?? []));
  }
  return { parameters, cookies };
}

export async function sessionEndedOf(
  features: readonly Feature[],
  deps: SessionEndedDependencies,
  input: SessionEndedInput,
): Promise<{ cookies: string[]; frontchannelLogoutUris: string[] }> {
  const cookies: string[] = [];
  const frontchannelLogoutUris: string[] = [];
  for (const feature of features) {
    const ended = feature.session?.ended;
    if (ended === undefined) continue;
    const result = await ended(deps, input);
    cookies.push(...(result.cookies ?? []));
    frontchannelLogoutUris.push(...(result.frontchannelLogoutUris ?? []));
  }
  return { cookies, frontchannelLogoutUris };
}
