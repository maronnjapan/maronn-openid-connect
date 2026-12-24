import { generateRandomString, type JwkSet } from '../../core/index.js';
import type { ValidatedClientRegistration } from './registration-request.js';

export interface DynamicallyRegisteredClient {
  clientId: string;
  clientSecret?: string;
  clientType: 'confidential' | 'public';
  redirectUris: string[];
  grantTypes: string[];
  responseTypes: string[];
  tokenEndpointAuthMethods: [string];
  scope?: string[];
  defaultMaxAge?: number;
  idTokenSignedResponseAlg?: string;
  userinfoSignedResponseAlg?: string;
  jwks?: JwkSet;
  jwksUri?: string;
  requestObjectSigningAlg?: string;
  tokenEndpointAuthSigningAlg?: string;
  requestUris?: string[];
  clientName?: string;
  clientUri?: string;
  logoUri?: string;
  policyUri?: string;
  tosUri?: string;
  clientIdIssuedAt: number;
  metadata: Record<string, unknown>;
}

export interface BuildRegisteredClientOptions {
  generateClientId?: () => string;
  generateClientSecret?: () => string;
  now?: () => number;
  clientSecretAuthMethods?: readonly string[];
}

const CLIENT_ID_PREFIX = 'dcr-';

export const CLIENT_SECRET_AUTH_METHODS: readonly string[] = [
  'client_secret_basic',
  'client_secret_post',
  'client_secret_jwt',
];

export function buildRegisteredClient(
  metadata: ValidatedClientRegistration,
  options?: BuildRegisteredClientOptions,
): DynamicallyRegisteredClient {
  const generateClientId =
    options?.generateClientId ?? (() => `${CLIENT_ID_PREFIX}${generateRandomString(16)}`);
  const generateClientSecret =
    options?.generateClientSecret ?? (() => generateRandomString(32));
  const now = options?.now ?? Date.now;
  const clientSecretAuthMethods = options?.clientSecretAuthMethods ?? CLIENT_SECRET_AUTH_METHODS;

  const isPublic = metadata.tokenEndpointAuthMethod === 'none';
  const issuesSecret = clientSecretAuthMethods.includes(metadata.tokenEndpointAuthMethod);
  return {
    clientId: generateClientId(),
    ...(issuesSecret ? { clientSecret: generateClientSecret() } : {}),
    clientType: isPublic ? 'public' : 'confidential',
    redirectUris: [...metadata.redirectUris],
    grantTypes: [...metadata.grantTypes],
    responseTypes: [...metadata.responseTypes],
    tokenEndpointAuthMethods: [metadata.tokenEndpointAuthMethod],
    ...(metadata.scope === undefined ? {} : { scope: [...metadata.scope] }),
    ...(metadata.defaultMaxAge === undefined ? {} : { defaultMaxAge: metadata.defaultMaxAge }),
    idTokenSignedResponseAlg: metadata.idTokenSignedResponseAlg,
    ...(metadata.userinfoSignedResponseAlg === undefined
      ? {}
      : { userinfoSignedResponseAlg: metadata.userinfoSignedResponseAlg }),
    ...(metadata.jwks === undefined ? {} : { jwks: { keys: metadata.jwks.keys.map((key) => ({ ...key })) } }),
    ...(metadata.jwksUri === undefined ? {} : { jwksUri: metadata.jwksUri }),
    ...(metadata.requestObjectSigningAlg === undefined
      ? {}
      : { requestObjectSigningAlg: metadata.requestObjectSigningAlg }),
    ...(metadata.tokenEndpointAuthSigningAlg === undefined
      ? {}
      : { tokenEndpointAuthSigningAlg: metadata.tokenEndpointAuthSigningAlg }),
    ...(metadata.requestUris === undefined ? {} : { requestUris: [...metadata.requestUris] }),
    ...(metadata.clientName === undefined ? {} : { clientName: metadata.clientName }),
    ...(metadata.clientUri === undefined ? {} : { clientUri: metadata.clientUri }),
    ...(metadata.logoUri === undefined ? {} : { logoUri: metadata.logoUri }),
    ...(metadata.policyUri === undefined ? {} : { policyUri: metadata.policyUri }),
    ...(metadata.tosUri === undefined ? {} : { tosUri: metadata.tosUri }),
    clientIdIssuedAt: Math.floor(now() / 1000),
    metadata: { ...metadata.metadata },
  };
}

export function buildClientRegistrationResponse(
  client: DynamicallyRegisteredClient,
): Record<string, unknown> {
  return {
    client_id: client.clientId,
    ...(client.clientSecret === undefined
      ? {}
      : { client_secret: client.clientSecret, client_secret_expires_at: 0 }),
    client_id_issued_at: client.clientIdIssuedAt,
    ...client.metadata,
  };
}
