import type { ClientRegistration } from './app/_oidc-provider/config';

export type Environment = Readonly<Record<string, string | undefined>>;

function readPositiveInteger(env: Environment, name: string): number | undefined {
  const value = env[name];
  if (value === undefined || value === '') return undefined;
  if (!/^[1-9][0-9]*$/.test(value)) {
    throw new Error(`${name} must be a positive integer, not "${value}"`);
  }
  return Number(value);
}

export function readList(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

export function readRegisteredClients(encoded: string | undefined): ClientRegistration[] {
  if (encoded) {
    return JSON.parse(encoded) as ClientRegistration[];
  }
  return [
    {
      clientId: 'e2e-client',
      clientSecret: 'e2e-client-secret',
      redirectUris: ['http://127.0.0.1:3020/callback'],
      clientType: 'confidential',
      grantTypes: ['authorization_code', 'refresh_token'],
      tokenEndpointAuthMethods: ['client_secret_post'],
      responseTypes: ['code'],
    },
    {
      clientId: 'e2e-resource-server',
      clientSecret: 'e2e-resource-server-secret',
      redirectUris: ['http://127.0.0.1:3030/unused-callback'],
      clientType: 'confidential',
      grantTypes: ['authorization_code', 'refresh_token'],
      tokenEndpointAuthMethods: ['client_secret_basic'],
      responseTypes: ['code'],
    },
  ];
}

export function readDynamicClientRegistration(env: Environment): { maxRegisteredClients?: number } {
  const maxRegisteredClients = readPositiveInteger(env, 'OIDC_DCR_MAX_CLIENTS');
  return maxRegisteredClients === undefined ? {} : { maxRegisteredClients };
}

export function readCrossAppAccess(env: Environment): {
  allowedAudiences: string[];
  trustedIdentityProvider?: { issuer: string; jwksUri: string };
  allowActorTokens: boolean;
  actorTokenResolver?: 'access-token';
} {
  const trustedIssuer = env['XAA_TRUSTED_IDP_ISSUER'];
  return {
    allowedAudiences: readList(env['XAA_ALLOWED_AUDIENCES']),
    ...(trustedIssuer
      ? {
          trustedIdentityProvider: {
            issuer: trustedIssuer,
            jwksUri: env['XAA_TRUSTED_IDP_JWKS_URI'] || `${trustedIssuer}/.well-known/jwks.json`,
          },
        }
      : {}),
    allowActorTokens: env['XAA_ALLOW_ACTOR_TOKENS'] === '1',
    ...(env['XAA_ACTOR_TOKEN_RESOLVER'] === 'access-token' ? { actorTokenResolver: 'access-token' as const } : {}),
  };
}
