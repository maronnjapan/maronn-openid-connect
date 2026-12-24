import type { CustomClientMetadataValidator } from './registration-request.js';
import type { VerifiedSoftwareStatement } from './software-statement.js';
import { shared } from '../../shared.js';

export type InitialAccessTokenVerifier = (
  token: string,
  config: DynamicClientRegistrationConfig,
) => Promise<boolean> | boolean;

export type SoftwareStatementVerifier = (
  softwareStatement: string,
  config: DynamicClientRegistrationConfig,
) => Promise<VerifiedSoftwareStatement> | VerifiedSoftwareStatement;

export interface DynamicClientRegistrationConfig {
  maxRegisteredClients: number;
  maxRegistrationBodyBytes: number;
  tokenEndpointAuthMethods: readonly string[];
  grantTypes: readonly string[];
  jwksPurposes: readonly string[];
  acceptJwksUri: boolean;
  verifyInitialAccessToken: InitialAccessTokenVerifier | undefined;
  verifySoftwareStatement: SoftwareStatementVerifier | undefined;
  customClientMetadata: Readonly<Record<string, CustomClientMetadataValidator>>;
}

export const dynamicClientRegistrationConfig = shared<DynamicClientRegistrationConfig>(
  'dynamicClientRegistrationConfig',
  () => ({
    maxRegisteredClients: 100,
    maxRegistrationBodyBytes: 16384,
    tokenEndpointAuthMethods: ['client_secret_basic', 'client_secret_post', 'private_key_jwt', 'none'],
    grantTypes: ['authorization_code', 'refresh_token', 'implicit'],
    jwksPurposes: ['request_object', 'private_key_jwt', 'dpop', 'self_signed_tls_client_auth'],
    acceptJwksUri: true,
    verifyInitialAccessToken: undefined,
    verifySoftwareStatement: undefined,
    customClientMetadata: {},
  }),
);

export function extendDynamicClientRegistrationConfig(
  base: DynamicClientRegistrationConfig,
  additions: Partial<DynamicClientRegistrationConfig> = {},
): DynamicClientRegistrationConfig {
  const { tokenEndpointAuthMethods, grantTypes, jwksPurposes, customClientMetadata: customMetadata, ...replaced } = additions;
  const config: DynamicClientRegistrationConfig = { ...base };
  for (const [name, value] of Object.entries(replaced)) {
    if (value !== undefined) (config as unknown as Record<string, unknown>)[name] = value;
  }
  config.tokenEndpointAuthMethods = [...new Set([...base.tokenEndpointAuthMethods, ...(tokenEndpointAuthMethods ?? [])])];
  config.grantTypes = [...new Set([...base.grantTypes, ...(grantTypes ?? [])])];
  config.jwksPurposes = [...new Set([...base.jwksPurposes, ...(jwksPurposes ?? [])])];
  config.customClientMetadata = { ...base.customClientMetadata, ...customMetadata };
  return config;
}

declare module '../../app.js' {
  interface OidcProviderOptions {
    dynamicClientRegistration?: Partial<DynamicClientRegistrationConfig>;
  }
}

declare module '../../config.js' {
  interface RegisteredClient {
    registrationMetadata?: Readonly<Record<string, unknown>>;
  }
}
