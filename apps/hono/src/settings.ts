/**
 * The settings of the app, read from environment variables.
 *
 * Every variable is optional: left unset, the provider keeps the defaults of
 * the code in oidc-provider/. tests/e2e starts the app with them set, and so
 * can you (see README.md).
 */
import {
  createCachedSigningKeyProvider,
  selectPreferredAcr,
  type AcrResolver,
  type SigningKey,
  type SigningKeyProvider,
} from '@maronn-openid-connect/core';
import type { WagDraft02Permissions } from '@maronn-openid-connect/experimental/wag-draft-02';
import type { ClientRegistration, ProviderConfig } from './oidc-provider/config.js';
import type { WagDraft02RegistrationConfig } from './oidc-provider/features/wag-draft-02/config.js';

export type Environment = Readonly<Record<string, string | undefined>>;

/** A positive integer variable; a value that is not one stops the app instead of being half-read. */
function readPositiveInteger(env: Environment, name: string): number | undefined {
  const value = env[name];
  if (value === undefined || value === '') return undefined;
  if (!/^[1-9][0-9]*$/.test(value)) {
    throw new Error(`${name} must be a positive integer, not "${value}"`);
  }
  return Number(value);
}

/** A non-negative integer variable (0 included); a value that is not one stops the app. */
function readNonNegativeInteger(env: Environment, name: string): number | undefined {
  const value = env[name];
  if (value === undefined || value === '') return undefined;
  if (!/^(0|[1-9][0-9]*)$/.test(value)) {
    throw new Error(`${name} must be a non-negative integer, not "${value}"`);
  }
  return Number(value);
}

/** Where the app listens and the issuer it answers as. */
export function readServerAddress(env: Environment): { host: string; port: number; issuer: string } {
  const host = env['HOST'] ?? '127.0.0.1';
  const port = readPositiveInteger(env, 'PORT') ?? 3010;
  return { host, port, issuer: env['ISSUER'] ?? `http://${host}:${port}` };
}

/** A comma-separated list, without empty entries. */
export function readList(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

/**
 * The clients of OIDC_CLIENTS_JSON (a JSON array of ClientRegistration), or
 * the two clients tests/e2e uses by default.
 */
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

/**
 * EXPERIMENTAL (RP-Initiated Logout 1.0 §3): the per-client registry of
 * post_logout_redirect_uri values, as JSON ({ [clientId]: string[] }).
 * undefined when the variable is unset: every logout then ends on the OP's
 * completed page.
 */
export function readPostLogoutRedirectUris(env: Environment): Record<string, string[]> | undefined {
  const encoded = env['OIDC_POST_LOGOUT_REDIRECT_URIS_JSON'];
  return encoded ? (JSON.parse(encoded) as Record<string, string[]>) : undefined;
}

/**
 * EXPERIMENTAL (RFC 7591): the inventory cap of dynamic client registration.
 * An unset variable keeps the default of the code (100). The verifier
 * functions of the registration config (initial access token, software
 * statement) are code, not environment: set them through the
 * dynamicClientRegistration option of createApp() / applyOidc().
 */
export function readDynamicClientRegistration(env: Environment): { maxRegisteredClients?: number } {
  const maxRegisteredClients = readPositiveInteger(env, 'OIDC_DCR_MAX_CLIENTS');
  return maxRegisteredClients === undefined ? {} : { maxRegisteredClients };
}

/**
 * The jwks_uri of the clients (RFC 7591 §2): OIDC_ALLOW_INSECURE_CLIENT_JWKS_URI=1
 * lets a jwks_uri use http and loopback or private addresses (tests/e2e
 * serves the keys of its client at http://127.0.0.1:3020), and
 * OIDC_CLIENT_JWKS_URI_CACHE_TTL_SECONDS / OIDC_CLIENT_JWKS_URI_REFETCH_INTERVAL_SECONDS
 * replace how long keys without max-age are kept and how often an unknown kid
 * fetches the jwks_uri again (0: every time). An unset variable keeps the
 * default of config.ts.
 */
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

/**
 * The request_uri of the authorization requests (OIDC Core 1.0 §6.2):
 * OIDC_ALLOW_INSECURE_REQUEST_URI=1 lets a request_uri use http and loopback
 * or private addresses (tests/e2e serves its Request Objects at
 * http://127.0.0.1:3020), and OIDC_REQUIRE_REQUEST_URI_REGISTRATION=1 fetches
 * only the request_uris a client registered (OIDC Discovery 1.0 §3
 * require_request_uri_registration). An unset variable keeps the default of
 * the request-object feature.
 */
export function readRequestUri(
  env: Environment,
): Partial<Pick<ProviderConfig, 'allowInsecureRequestUri' | 'requireRequestUriRegistration'>> {
  return {
    ...(env['OIDC_ALLOW_INSECURE_REQUEST_URI'] === '1' ? { allowInsecureRequestUri: true } : {}),
    ...(env['OIDC_REQUIRE_REQUEST_URI_REGISTRATION'] === '1' ? { requireRequestUriRegistration: true } : {}),
  };
}

/**
 * OAuth 2.0 beside OpenID Connect. OIDC_REQUIRE_OPENID_SCOPE=1 makes the
 * provider answer OpenID Connect requests only: an authorization request
 * whose scope has no openid is invalid_scope (OIDC Core 1.0 §3.1.2.1), as it
 * was before the provider accepted OAuth 2.0 requests.
 * OIDC_CLIENT_CREDENTIALS_ALLOWED_AUDIENCES lists, separated by commas, the
 * resources a client_credentials request may name with its audience
 * parameter (RFC 8707 §2). An unset variable keeps the default of config.ts
 * and of the client-credentials feature: requests without openid are accepted,
 * and no audience may be named.
 */
export function readOAuthProfile(
  env: Environment,
): Partial<Pick<ProviderConfig, 'requireOpenIdScope' | 'clientCredentialsAllowedAudiences'>> {
  const allowedAudiences = readList(env['OIDC_CLIENT_CREDENTIALS_ALLOWED_AUDIENCES']);
  return {
    ...(env['OIDC_REQUIRE_OPENID_SCOPE'] === '1' ? { requireOpenIdScope: true } : {}),
    ...(allowedAudiences.length > 0 ? { clientCredentialsAllowedAudiences: allowedAudiences } : {}),
  };
}

/**
 * EXPERIMENTAL (Cross-App Access / ID-JAG): the trust configuration, so two
 * instances of the app can play the IdP and the resource authorization server
 * against each other (tests/e2e does exactly that).
 */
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
    // Actor tokens (act claim) are an opt-in extension beyond the draft's
    // normative scope, so they stay off unless the deployment flips this.
    allowActorTokens: env['XAA_ALLOW_ACTOR_TOKENS'] === '1',
    ...(env['XAA_ACTOR_TOKEN_RESOLVER'] === 'access-token' ? { actorTokenResolver: 'access-token' as const } : {}),
  };
}

/**
 * A Workload Identity Provider registration as WAG_DRAFT_02_REGISTRATIONS_JSON
 * writes it: the registration of features/wag-draft-02/config.ts, with the
 * scopes and the resources its policy grants every Agent instead of a
 * function (draft-carleton-workload-authz-grant-02 §6.2).
 */
export type WagDraft02RegistrationSetting = Omit<WagDraft02RegistrationConfig, 'permissions'> & {
  permissions: WagDraft02Permissions;
};

/** Whether a value is an array of strings. */
function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

/**
 * Read the Workload Identity Providers of WAG_DRAFT_02_REGISTRATIONS_JSON, a
 * JSON array of WagDraft02RegistrationSetting (EXPERIMENTAL, Workload
 * Authorization Grant, draft-carleton-workload-authz-grant-02), so a
 * deployment of the app (the map's OP among them) accepts the grants of one
 * without code. A policy that reads the claims of the assertion (draft-02
 * §6.2) is code: set wagDraft02Config.registrations instead. An unset variable
 * gives no registration, and the fail-safe default of
 * features/wag-draft-02/config.ts stays: every grant is rejected. A
 * registration without the scopes and the resources of its policy stops the
 * app instead of being half-read; the rest of a registration is checked by the
 * token endpoint, as one set in code is.
 */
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

/**
 * OIDC Core 1.0 §2 / §3.1.2.1: when a client requests an acr via `acr_values`
 * (or `claims.id_token.acr.values`), echo the most-preferred requested value
 * back as the `acr` of the ID Token and the access token, with `amr: ['pwd']`,
 * the method of the password form (RFC 8176). This app treats every requested
 * acr as satisfiable — a real deployment must map this to its actual
 * authentication context instead of echoing the request.
 */
export const echoRequestedAcr: AcrResolver = async ({ requestedAcrValues }) => {
  const acr = selectPreferredAcr(requestedAcrValues);
  if (acr === undefined) return undefined;
  return { acr, amr: ['pwd'] };
};

/** The signing keys of the app and the way to rotate them while it runs. */
export interface RotatingSigningKeys {
  signingKeyProvider: SigningKeyProvider;
  /**
   * Generate a new RS256 key with a kid of its own, put it first (new tokens
   * are signed with it) and keep the earlier keys after it (still published
   * at the JWKS endpoint, so the tokens they signed still verify). Answers
   * the kids in the order of the JWKS.
   */
  rotateSigningKey(): Promise<{ kid: string; kids: string[] }>;
}

/**
 * RS256 の署名鍵を起動時に作り、実行中にローテーションできるプロバイダと、ローテーションする関数を返す。
 * `initialKey` を渡すと、起動時に鍵を作らず、その鍵を最初の鍵にする（`readSigningKey()` が読む `OIDC_SIGNING_KEY_JWK` の鍵）。
 *
 * 最初の鍵の `kid` は `keyId` で、ローテーションのたびに `keyId-rotated-<回数>` の `kid` の鍵を作って先頭に足し、それまでの鍵を後ろに残す（OIDC Core 1.0 §10.1.1）。
 * プロバイダは 60 秒キャッシュするが、ローテーションした直後にキャッシュを捨てる（core の `createCachedSigningKeyProvider()` の `invalidate()`）ので、次のリクエストから新しい鍵で署名し、JWKS に公開する。
 * 作った鍵はメモリにだけあり、再起動で消える。再起動しても同じ鍵で署名するには `OIDC_SIGNING_KEY_JWK` を設定する。
 *
 * @spec OIDC Core 1.0 §10.1.1
 */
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

/**
 * The signing key of OIDC_SIGNING_KEY_JWK: a private RS256 JWK (with its
 * kid, else OIDC_SIGNING_KEY_ID), imported, so the app signs with the same
 * key after a restart and the tokens it issued before still verify (OIDC
 * Core 1.0 §10.1.1). undefined when the variable is unset: the app then
 * generates a key at startup (createRotatingSigningKeyProvider). A value
 * that is not a private RSA JWK stops the app.
 */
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

/** A private RS256 JWK as the app's signing key, with its public half published under keyId. */
async function importSigningKey(jwk: JsonWebKey, keyId: string): Promise<SigningKey> {
  const { kty, n, e, d, p, q, dp, dq, qi } = jwk;
  const privateKey = await crypto.subtle.importKey('jwk', { kty, n, e, d, p, q, dp, dq, qi }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, true, ['sign']);
  const publicJwk = { kty: 'RSA', n, e, alg: 'RS256', use: 'sig', kid: keyId } as JsonWebKey & { alg?: string; use?: string; kid?: string };
  return { privateKey, publicJwk, keyId };
}
