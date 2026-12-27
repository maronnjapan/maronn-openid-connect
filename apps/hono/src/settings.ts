import {
  createCachedSigningKeyProvider,
  selectPreferredAcr,
  type AcrResolver,
  type SigningKey,
  type SigningKeyProvider,
} from './oidc-provider/core/index.js';
import type { WagDraft02Permissions } from '@maronn-openid-connect/experimental/wag-draft-02';
import type { ClientRegistration, ProviderConfig } from './oidc-provider/config.js';
import type { WagDraft02RegistrationConfig } from './oidc-provider/features/wag-draft-02/config.js';

export type Environment = Readonly<Record<string, string | undefined>>;

function readPositiveInteger(env: Environment, name: string): number | undefined {
  const value = env[name];
  if (value === undefined || value === '') return undefined;
  if (!/^[1-9][0-9]*$/.test(value)) {
    throw new Error(`${name} must be a positive integer, not "${value}"`);
  }
  return Number(value);
}

function readNonNegativeInteger(env: Environment, name: string): number | undefined {
  const value = env[name];
  if (value === undefined || value === '') return undefined;
  if (!/^(0|[1-9][0-9]*)$/.test(value)) {
    throw new Error(`${name} must be a non-negative integer, not "${value}"`);
  }
  return Number(value);
}

export function readServerAddress(env: Environment): { host: string; port: number; issuer: string } {
  const host = env['HOST'] ?? '127.0.0.1';
  const port = readPositiveInteger(env, 'PORT') ?? 3010;
  return { host, port, issuer: env['ISSUER'] ?? `http://${host}:${port}` };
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

export function readClientJwksUri(
  env: Environment,
): Partial<
  Pick<ProviderConfig, 'allowInsecureClientJwksUri' | 'clientJwksUriCacheTtlSeconds' | 'clientJwksUriRefetchIntervalSeconds'>
> {
  const ttlSeconds = readNonNegativeInteger(env, 'OIDC_CLIENT_JWKS_URI_CACHE_TTL_SECONDS');
  const refetchIntervalSeconds = readNonNegativeInteger(env, 'OIDC_CLIENT_JWKS_URI_REFETCH_INTERVAL_SECONDS');
  return {
    ...(env['OIDC_ALLOW_INSECURE_CLIENT_JWKS_URI'] === '1' ? { allowInsecureClientJwksUri: true } : {}),
    ...(ttlSeconds === undefined ? {} : { clientJwksUriCacheTtlSeconds: ttlSeconds }),
    ...(refetchIntervalSeconds === undefined ? {} : { clientJwksUriRefetchIntervalSeconds: refetchIntervalSeconds }),
  };
}

export function readRequestUri(
  env: Environment,
): Partial<Pick<ProviderConfig, 'allowInsecureRequestUri' | 'requireRequestUriRegistration'>> {
  return {
    ...(env['OIDC_ALLOW_INSECURE_REQUEST_URI'] === '1' ? { allowInsecureRequestUri: true } : {}),
    ...(env['OIDC_REQUIRE_REQUEST_URI_REGISTRATION'] === '1' ? { requireRequestUriRegistration: true } : {}),
  };
}

export function readOAuthProfile(
  env: Environment,
): Partial<Pick<ProviderConfig, 'requireOpenIdScope' | 'clientCredentialsAllowedAudiences'>> {
  const allowedAudiences = readList(env['OIDC_CLIENT_CREDENTIALS_ALLOWED_AUDIENCES']);
  return {
    ...(env['OIDC_REQUIRE_OPENID_SCOPE'] === '1' ? { requireOpenIdScope: true } : {}),
    ...(allowedAudiences.length > 0 ? { clientCredentialsAllowedAudiences: allowedAudiences } : {}),
  };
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

export type WagDraft02RegistrationSetting = Omit<WagDraft02RegistrationConfig, 'permissions'> & {
  permissions: WagDraft02Permissions;
};

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

export function readWagDraft02Registrations(env: Environment): WagDraft02RegistrationSetting[] {
  const encoded = env['WAG_DRAFT_02_REGISTRATIONS_JSON'];
  if (!encoded) return [];
  const registrations: unknown = JSON.parse(encoded);
  if (!Array.isArray(registrations)) {
    throw new Error('WAG_DRAFT_02_REGISTRATIONS_JSON must be a JSON array of registrations');
  }
  for (const registration of registrations as Array<Partial<WagDraft02RegistrationSetting> | null>) {
    const permissions = registration?.permissions;
    if (!isStringArray(permissions?.scopes) || !isStringArray(permissions?.resources)) {
      throw new Error(
        `WAG_DRAFT_02_REGISTRATIONS_JSON: the registration "${registration?.id ?? ''}" must have permissions with the scopes and the resources as arrays of strings`,
      );
    }
  }
  return registrations as WagDraft02RegistrationSetting[];
}

export const echoRequestedAcr: AcrResolver = async ({ requestedAcrValues, amr }) => {
  const acr = selectPreferredAcr(requestedAcrValues);
  if (acr === undefined) return undefined;
  return { acr, amr: amr ?? ['pwd'] };
};

export interface RotatingSigningKeys {
  signingKeyProvider: SigningKeyProvider;
  rotateSigningKey(): Promise<{ kid: string; kids: string[] }>;
}

export function createRotatingSigningKeyProvider(keyId: string, initialKey?: Promise<SigningKey>): RotatingSigningKeys {
  const keys: Array<Promise<SigningKey>> = [initialKey ?? generateSigningKey(keyId)];
  let rotations = 0;
  const signingKeyProvider = createCachedSigningKeyProvider(
    {
      async getSigningKeys(): Promise<SigningKey[]> {
        return Promise.all(keys);
      },
    },
    60_000,
  );
  return {
    signingKeyProvider,
    async rotateSigningKey() {
      rotations += 1;
      const key = await generateSigningKey(`${keyId}-rotated-${rotations}`);
      keys.unshift(Promise.resolve(key));
      signingKeyProvider.invalidate();
      return { kid: key.keyId, kids: (await Promise.all(keys)).map((current) => current.keyId) };
    },
  };
}

async function generateSigningKey(keyId: string): Promise<SigningKey> {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  );
  const publicJwk = (await crypto.subtle.exportKey('jwk', keyPair.publicKey)) as JsonWebKey & {
    alg?: string;
    use?: string;
    kid?: string;
  };
  publicJwk.alg = 'RS256';
  publicJwk.use = 'sig';
  publicJwk.kid = keyId;
  return { privateKey: keyPair.privateKey, publicJwk, keyId };
}

export function readSigningKey(env: Environment): Promise<SigningKey> | undefined {
  const encoded = env['OIDC_SIGNING_KEY_JWK'];
  if (!encoded) return undefined;
  const jwk = JSON.parse(encoded) as JsonWebKey & { kid?: string };
  if (jwk.kty !== 'RSA' || typeof jwk.d !== 'string' || typeof jwk.n !== 'string' || typeof jwk.e !== 'string') {
    throw new Error('OIDC_SIGNING_KEY_JWK must be a private RSA JWK');
  }
  const keyId = jwk.kid ?? env['OIDC_SIGNING_KEY_ID'] ?? 'app-hono-rs256-key';
  return importSigningKey(jwk, keyId);
}

async function importSigningKey(jwk: JsonWebKey, keyId: string): Promise<SigningKey> {
  const { kty, n, e, d, p, q, dp, dq, qi } = jwk;
  const privateKey = await crypto.subtle.importKey('jwk', { kty, n, e, d, p, q, dp, dq, qi }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, true, ['sign']);
  const publicJwk = { kty: 'RSA', n, e, alg: 'RS256', use: 'sig', kid: keyId } as JsonWebKey & { alg?: string; use?: string; kid?: string };
  return { privateKey, publicJwk, keyId };
}
