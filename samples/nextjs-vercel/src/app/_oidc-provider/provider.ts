import {
  createCachedSigningKeyProvider,
  selectPreferredAcr,
  type AcrResolver,
  type SigningKey,
  type SigningKeyProvider,
} from './core';
import {
  createProviderDependencies,
  loadSigningKeys,
  type OidcProviderOptions,
  type ProviderSigningKeys,
} from './app';
import type { ProviderConfig } from './config';
import {
  createClientKeyResolver,
  createClientResolver,
  createDatabase,
  createProviderStores,
} from './db';
import type { ProviderDependencies } from './dependencies';
import type { ProviderEdge } from './edge';
import type { ProviderRequest } from './http';
import type { CustomSessionRequestInput } from './session';

const issuer = process.env.OIDC_ISSUER ?? process.env.ISSUER ?? 'http://localhost:3000';

const signingKeyRegistry = globalThis as typeof globalThis & {
  __oidcSigningKeyProvider?: SigningKeyProvider;
};

const signingKeyProvider: SigningKeyProvider = (signingKeyRegistry.__oidcSigningKeyProvider ??=
  createCachedSigningKeyProvider(createEphemeralRs256KeyProvider(), 60_000));

export const options: OidcProviderOptions = {
  config: {
    issuer,
    accessTokenExpiresIn: 3600,
    idTokenExpiresIn: 3600,
    refreshTokenAbsoluteLifetime: 7776000,
    accessTokenFormat: 'jwt',
    authorizationCodeTtl: 300,
    allowInsecureClientJwksUri: process.env.OIDC_ALLOW_INSECURE_CLIENT_JWKS_URI === '1',
    requireOpenIdScope: process.env.OIDC_REQUIRE_OPENID_SCOPE === '1',
    ...secondsFromEnvironment('clientJwksUriCacheTtlSeconds', 'OIDC_CLIENT_JWKS_URI_CACHE_TTL_SECONDS'),
    ...secondsFromEnvironment('clientJwksUriRefetchIntervalSeconds', 'OIDC_CLIENT_JWKS_URI_REFETCH_INTERVAL_SECONDS'),
  },
  signingKeyProvider,
  acrResolver,
};

function secondsFromEnvironment<Name extends keyof ProviderConfig>(
  field: Name,
  variable: string,
): Partial<Record<Name, number>> {
  const value = process.env[variable];
  if (value === undefined || value === '') return {};
  if (!/^(0|[1-9][0-9]*)$/.test(value)) {
    throw new Error(`${variable} must be a non-negative integer, not "${value}"`);
  }
  return { [field]: Number(value) } as Partial<Record<Name, number>>;
}

const database = createDatabase();

export const stores = createProviderStores(database);

export async function dependencies(): Promise<ProviderDependencies | undefined> {
  let signingKeys: ProviderSigningKeys;
  try {
    signingKeys = await loadSigningKeys(options);
  } catch {
    return undefined;
  }
  return createProviderDependencies(options, {
    ...signingKeys,
    stores,
    clientResolver: options.clientResolver ?? createClientResolver(database),
    clientKeyResolver: options.clientKeyResolver ?? createClientKeyResolver(database),
  });
}

export function customSessionRequestInputOf(_request: ProviderRequest): CustomSessionRequestInput {
  return {};
}

export const edge: ProviderEdge = { customSessionRequestInputOf };

export const corsOrigins: string | readonly string[] = process.env.OIDC_CORS_ORIGINS ?? issuer;

export async function acrResolver({ requestedAcrValues, amr }: Parameters<AcrResolver>[0]): ReturnType<AcrResolver> {
  const acr = selectPreferredAcr(requestedAcrValues);
  if (acr === undefined) return undefined;
  return { acr, amr: amr ?? ['pwd'] };
}

function createEphemeralRs256KeyProvider(): SigningKeyProvider {
  const keyPromise = generateSigningKey();
  return {
    async getSigningKeys(): Promise<SigningKey[]> {
      return [await keyPromise];
    },
  };
}

async function generateSigningKey(): Promise<SigningKey> {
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
  const publicJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey) as JsonWebKey & {
    alg?: string;
    use?: string;
    kid?: string;
  };
  publicJwk.alg = 'RS256';
  publicJwk.use = 'sig';
  publicJwk.kid = process.env.OIDC_SIGNING_KEY_ID ?? 'nextjs-rs256-key';

  return {
    privateKey: keyPair.privateKey,
    publicJwk,
    keyId: publicJwk.kid,
  };
}
