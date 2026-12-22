import express from 'express';
import {
  createCachedSigningKeyProvider,
  selectPreferredAcr,
  type AcrResolver,
  type SigningKey,
} from './oidc-provider/core/index.js';
import { applyOidc } from './oidc-provider/express.js';
import type { ClientRegistration } from './oidc-provider/config.js';
import { createDatabase, registerClient, registerUser } from './oidc-provider/db/index.js';
import { developmentUsers } from './oidc-provider/development.js';
import type { GoogleLoginConfig } from './oidc-provider/features/google-login/config.js';

const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? '3010');

export const issuer = process.env.ISSUER ?? `http://${host}:${port}`;
export const clientId = 'e2e-client';
export const clientSecret = 'e2e-client-secret';
export const clientRedirectUri =
  process.env.CLIENT_REDIRECT_URI ?? 'http://127.0.0.1:3020/callback';
export const resourceServerClientId = 'e2e-resource-server';
export const resourceServerClientSecret = 'e2e-resource-server-secret';
export const resourceServerRedirectUri =
  process.env.RESOURCE_SERVER_REDIRECT_URI ?? 'http://127.0.0.1:3030/unused-callback';

// The generated app reads its clients from the client tables of db/ (--db), so
// the sample clients (OIDC_CLIENTS_JSON, or the E2E defaults below) are
// registered there at startup. registerClient() replaces an earlier
// registration of the same client_id, so a restart picks up changed clients.
const clients = readRegisteredClients();
for (const client of clients.values()) {
  await registerClient(createDatabase(), client);
}

// Users are read from the users table too. E2E and the conformance suite sign
// in as the development users of development.ts (testuser / otheruser,
// password "password"), so they are registered there with their claims.
for (const user of developmentUsers) {
  await registerUser(createDatabase(), user);
}

const allowNonPkceAuthorizationCodeFlow =
  process.env.OIDC_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW === '1';
// OIDC Core 1.0 §6.1 / RFC 9101: accepting unsigned (alg:none) Request Objects is a
// security relaxation used only for OIDF Basic OP conformance, where the
// oidcc-unsigned-request-object-... and oidcc-ensure-request-object-with-redirect-uri
// modules are skipped unless the OP advertises 'none' in
// request_object_signing_alg_values_supported. Default off (signed-only).
const allowUnsignedRequestObject =
  process.env.OIDC_ALLOW_UNSIGNED_REQUEST_OBJECT === '1';

// RFC 7591 §2 jwks_uri: the generated OP fetches the keys of a client from the
// jwks_uri it registered. Only https URLs of public hosts by default;
// OIDC_ALLOW_INSECURE_CLIENT_JWKS_URI=1 also lets http and loopback or private
// addresses through, for development (tests/e2e serves its keys over http on
// 127.0.0.1). The two others replace how long keys without max-age are kept
// and how often an unknown kid fetches the jwks_uri again (0: every time).
const clientJwksUriCacheTtlSeconds = secondsFromEnv('OIDC_CLIENT_JWKS_URI_CACHE_TTL_SECONDS');
const clientJwksUriRefetchIntervalSeconds = secondsFromEnv('OIDC_CLIENT_JWKS_URI_REFETCH_INTERVAL_SECONDS');
const clientJwksUri = {
  allowInsecureClientJwksUri: process.env.OIDC_ALLOW_INSECURE_CLIENT_JWKS_URI === '1',
  ...(clientJwksUriCacheTtlSeconds === undefined ? {} : { clientJwksUriCacheTtlSeconds }),
  ...(clientJwksUriRefetchIntervalSeconds === undefined ? {} : { clientJwksUriRefetchIntervalSeconds }),
};

// OIDC Core 1.0 §6.2 request_uri: the generated OP fetches the Request Object
// a client passes by reference, from https URLs of public hosts by default.
// OIDC_ALLOW_INSECURE_REQUEST_URI=1 also lets http and loopback or private
// addresses through, for development (tests/e2e serves its Request Objects
// over http on 127.0.0.1), and OIDC_REQUIRE_REQUEST_URI_REGISTRATION=1 fetches
// only the request_uris a client registered (require_request_uri_registration).
const requestUri = {
  allowInsecureRequestUri: process.env.OIDC_ALLOW_INSECURE_REQUEST_URI === '1',
  requireRequestUriRegistration: process.env.OIDC_REQUIRE_REQUEST_URI_REGISTRATION === '1',
};

// OIDC Core 1.0 §10.1.1: the signing key is generated at startup, and
// POST /operator/signing-keys/rotate (below) rotates it while the sample runs:
// a new key with a kid of its own signs from the next request on, and the old
// ones stay in the JWKS. The route answers only a request that presents
// OIDC_SIGNING_KEY_ROTATION_TOKEN as a Bearer token, and exists only when it
// is set (the conformance run and tests/e2e set it; never set it in production).
const signingKeys: Array<Promise<SigningKey>> = [generateSigningKey('e2e-rs256-key')];
const signingKeyProvider = createCachedSigningKeyProvider(
  { getSigningKeys: () => Promise.all(signingKeys) },
  60_000,
);
const signingKeyRotationToken = process.env.OIDC_SIGNING_KEY_ROTATION_TOKEN;


// EXTENSION (google-login): "Sign in with Google" is enabled only when
// GOOGLE_CLIENT_ID is set. The login page then renders the Google button next to
// the password form, and Google posts the ID token to <issuer>/login/google,
// which must be registered as an authorized redirect URI of that OAuth client.
// GOOGLE_HOSTED_DOMAIN (optional) restricts sign-in to one Google Workspace domain.
const googleLogin = readGoogleLoginConfig();

// OIDC Core 1.0 §2 / §3.1.2.1: when a client requests an acr via `acr_values`
// (or `claims.id_token.acr.values`), echo the most-preferred requested value back
// as the `acr` of the ID Token and the access token. The generated OP does that
// without any resolver too; this one also reports `amr: ['pwd']`, the method of
// the sample's password form (RFC 8176). The OIDF
// oidcc-ensure-request-with-acr-values-succeeds module only requires that the
// returned acr is one of the requested values
// (ValidateIdTokenACRClaimAgainstAcrValuesRequest). This sample treats every
// requested acr as satisfiable — a real deployment must map this to its actual
// authentication context instead of echoing the request.
const sampleAcrResolver: AcrResolver = async ({ requestedAcrValues }) => {
  const acr = selectPreferredAcr(requestedAcrValues);
  if (acr === undefined) return undefined;
  return { acr, amr: ['pwd'] };
};

export const app = express();

app.get('/', (_req, res) => {
  res.type('text/plain').send('maronn-openid-connect Express sample');
});
app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});
if (signingKeyRotationToken) {
  app.post('/operator/signing-keys/rotate', async (req, res) => {
    if (req.get('authorization') !== `Bearer ${signingKeyRotationToken}`) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    res.json(await rotateSigningKey());
  });
}

// EXPERIMENTAL (RFC 7591): the E2E suite starts a second instance of this
// sample with a small inventory cap, so the 429 path can be exercised over
// real HTTP. With the var unset the generated default stays (cap 100). The
// verifier functions of the registration config (initial access token,
// software statement) are code, not environment: pass them here as
// verifyInitialAccessToken / verifySoftwareStatement when a deployment needs
// them; the generated code verifies neither on its own.
const dynamicClientRegistration = {
  ...(process.env.OIDC_DCR_MAX_CLIENTS
    ? { maxRegisteredClients: Number(process.env.OIDC_DCR_MAX_CLIENTS) }
    : {}),
};

applyOidc(app, {
  config: {
    issuer,
    accessTokenExpiresIn: 3600,
    idTokenExpiresIn: 3600,
    refreshTokenAbsoluteLifetime: 7776000,
    accessTokenFormat: 'jwt',
    authorizationCodeTtl: 300,
    allowNonPkceAuthorizationCodeFlow,
    allowUnsignedRequestObject,
    ...clientJwksUri,
    ...requestUri,
    googleLogin,
  },
  signingKeyProvider,
  // The generated app keeps its data in the SQL tables of db/ (--db), on the
  // node:sqlite database of db/instance.ts, and reads the clients from the same
  // tables. registerClient() above put OIDC_CLIENTS_JSON there, the keys of
  // each client included (client_jwks).
  acrResolver: sampleAcrResolver,
  dynamicClientRegistration,
  corsOrigins: issuer,
});

/**
 * Generates a new RS256 key, puts it first (new tokens are signed with it),
 * keeps the earlier ones after it, and drops the cached keys so the next
 * request signs with it and publishes it. Answers the kids in JWKS order.
 */
async function rotateSigningKey(): Promise<{ kid: string; kids: string[] }> {
  const key = await generateSigningKey(`e2e-rs256-key-rotated-${signingKeys.length}`);
  signingKeys.unshift(Promise.resolve(key));
  signingKeyProvider.invalidate();
  return { kid: key.keyId, kids: (await Promise.all(signingKeys)).map((current) => current.keyId) };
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
  const publicJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey) as JsonWebKey & {
    alg?: string;
    use?: string;
    kid?: string;
  };
  publicJwk.alg = 'RS256';
  publicJwk.use = 'sig';
  publicJwk.kid = keyId;
  return {
    privateKey: keyPair.privateKey,
    publicJwk,
    keyId,
  };
}

function readGoogleLoginConfig(): GoogleLoginConfig | undefined {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) return undefined;
  const hostedDomain = process.env.GOOGLE_HOSTED_DOMAIN;
  return hostedDomain ? { clientId, hostedDomain } : { clientId };
}

function readRegisteredClients(): ReadonlyMap<string, ClientRegistration> {
  const encoded = process.env.OIDC_CLIENTS_JSON;
  if (encoded) {
    return parseRegisteredClients(encoded);
  }

  return new Map<string, ClientRegistration>([
    [
      clientId,
      {
        clientId,
        clientSecret,
        redirectUris: [clientRedirectUri],
        clientType: 'confidential',
        grantTypes: ['authorization_code'],
        tokenEndpointAuthMethods: ['client_secret_post'],
        responseTypes: ['code'],
      },
    ],
    [
      resourceServerClientId,
      {
        clientId: resourceServerClientId,
        clientSecret: resourceServerClientSecret,
        redirectUris: [resourceServerRedirectUri],
        clientType: 'confidential',
        grantTypes: ['authorization_code'],
        tokenEndpointAuthMethods: ['client_secret_basic'],
        responseTypes: ['code'],
      },
    ],
  ]);
}

function parseRegisteredClients(encoded: string): ReadonlyMap<string, ClientRegistration> {
  const parsed: unknown = JSON.parse(encoded);
  if (!Array.isArray(parsed)) {
    throw new Error('OIDC_CLIENTS_JSON must be a JSON array');
  }

  return new Map(
    parsed.map((client) => {
      assertRegisteredClient(client);
      return [client.clientId, client];
    }),
  );
}

function assertRegisteredClient(value: unknown): asserts value is ClientRegistration {
  if (!isRecord(value) || typeof value.clientId !== 'string' || !Array.isArray(value.redirectUris)) {
    throw new Error('OIDC_CLIENTS_JSON entries must include clientId and redirectUris');
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * A setting of seconds from an environment variable: a non-negative integer, 0
 * included. An unset or empty variable leaves the setting out, so the default
 * of the generated config.ts stays.
 */
function secondsFromEnv(variable: string): number | undefined {
  const value = process.env[variable];
  if (value === undefined || value === '') return undefined;
  if (!/^(0|[1-9][0-9]*)$/.test(value)) {
    throw new Error(`${variable} must be a non-negative integer, not "${value}"`);
  }
  return Number(value);
}
