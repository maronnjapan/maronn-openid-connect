import {
  SUPPORTED_CLIENT_ASSERTION_SIGNING_ALGS,
  type ClientInfo,
  type ClientKeysByPurpose,
  type TokenClientInfo,
} from './core/index.js';
import { configOf } from './features/feature.js';
import { features } from './features/enabled.js';

export interface ProviderConfig {
  issuer: string;
  accessTokenExpiresIn: number;
  idTokenExpiresIn: number;
  refreshTokenAbsoluteLifetime: number;
  onlineRefreshTokenEnabled: boolean;
  accessTokenFormat: 'jwt' | 'opaque';
  authorizationCodeTtl: number;
  allowNonPkceAuthorizationCodeFlow: boolean;
  requireOpenIdScope: boolean;
  allowInsecureClientJwksUri: boolean;
  clientJwksUriCacheTtlSeconds: number;
  clientJwksUriCacheMinTtlSeconds: number;
  clientJwksUriCacheMaxTtlSeconds: number;
  clientJwksUriRefetchIntervalSeconds: number;
  clientJwksUriTimeoutMs: number;
  clientJwksUriMaxBytes: number;
  clientJwksUriMaxKeys: number;
  clientJwksUriCacheMaxEntries: number;
  clientJwksUriPurposes: readonly string[];
  tokenEndpointAuthSigningAlgValuesSupported: readonly string[];
  mtlsEndpointAliases: Readonly<Record<string, string>>;
  requireIssuerAsClientAssertionAudience: boolean;
  requireSenderConstrainedAccessTokens: boolean;
  requireConfidentialClients: boolean;
  allowedClientAuthMethods?: readonly string[];
  requiredResponseSigningAlg?: 'ES256' | 'RS256';
  allowInsecureClientDisplayUris: boolean;
  requireClientDisplayUriHostMatch: boolean;
}

const baseProviderConfig = {
  issuer: 'http://localhost:3000',
  accessTokenExpiresIn: 3600,
  idTokenExpiresIn: 3600,
  refreshTokenAbsoluteLifetime: 7776000,
  onlineRefreshTokenEnabled: true,
  accessTokenFormat: 'jwt',
  authorizationCodeTtl: 300,
  allowNonPkceAuthorizationCodeFlow: true,
  requireOpenIdScope: false,
  allowInsecureClientJwksUri: false,
  clientJwksUriCacheTtlSeconds: 300,
  clientJwksUriCacheMinTtlSeconds: 30,
  clientJwksUriCacheMaxTtlSeconds: 300,
  clientJwksUriRefetchIntervalSeconds: 30,
  clientJwksUriTimeoutMs: 3000,
  clientJwksUriMaxBytes: 65536,
  clientJwksUriMaxKeys: 32,
  clientJwksUriCacheMaxEntries: 1000,
  clientJwksUriPurposes: ['request_object', 'private_key_jwt', 'dpop', 'self_signed_tls_client_auth'],
  tokenEndpointAuthSigningAlgValuesSupported: [...SUPPORTED_CLIENT_ASSERTION_SIGNING_ALGS],
  mtlsEndpointAliases: {},
  requireIssuerAsClientAssertionAudience: false,
  requireSenderConstrainedAccessTokens: false,
  requireConfidentialClients: false,
  allowInsecureClientDisplayUris: false,
  requireClientDisplayUriHostMatch: false,
} satisfies Partial<ProviderConfig>;

export function createProviderConfig(
  overrides: Partial<ProviderConfig> = {},
): ProviderConfig {
  // [^config.1]
  return {
    ...baseProviderConfig,
    ...configOf(features),
    ...overrides,
  } as ProviderConfig;
}

export interface RegisteredClient extends ClientInfo, TokenClientInfo {
  userinfoSignedResponseAlg?: 'RS256' | 'ES256';
  idTokenSignedResponseAlg?: 'RS256' | 'ES256';
  jwksUri?: string;
  requestObjectSigningAlg?: string;
  requestUris?: string[];
  clientName?: string;
  clientUri?: string;
  logoUri?: string;
  policyUri?: string;
  tosUri?: string;
}

export type ClientRegistration = RegisteredClient & {
  keys?: ClientKeysByPurpose;
};
