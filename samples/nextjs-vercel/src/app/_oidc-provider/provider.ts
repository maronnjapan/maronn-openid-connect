/**
 * The wiring of the OpenID Provider: its options and the dependencies its
 * endpoints run with.
 *
 * This is the file to edit when wiring the OP into a project — read clients
 * from a database, load fixed signing keys, swap the storage backend, decide
 * acr / amr. handle.ts calls dependencies() for the dependencies of each
 * request (ProviderDependencies, dependencies.ts) and hands that object to the
 * endpoint, which passes it to the steps; nothing below them imports this file.
 *
 * Next.js bundles Route Handlers apart from pages and Server Actions and
 * loads this file once for each, so what has to be the same instance for both
 * is kept on globalThis: the signing key here, the store under the database
 * in db/ (db/database.ts without --db, db/instance.ts with --db kv; with
 * --db sql, keep the connection there on globalThis) and the settings an app
 * replaces when it starts (shared(), shared.ts).
 */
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

/**
 * The public URL of this app. OIDC_ISSUER must be exactly that URL: it is the
 * iss of every token, and the origin every URL the OP builds for itself is
 * based on (OIDC Discovery 1.0 §3).
 */
const issuer = process.env.OIDC_ISSUER ?? process.env.ISSUER ?? 'http://localhost:3000';

// --- Signing keys -------------------------------------------------------------
//
// The key below is generated when the server starts, so issued tokens stop
// verifying after a restart and separate instances never share a key. Load
// fixed keys (an environment secret, a KMS, a JWKS file) for anything beyond
// local testing.

const signingKeyRegistry = globalThis as typeof globalThis & {
  __oidcSigningKeyProvider?: SigningKeyProvider;
};

/**
 * General-purpose signing keys: access tokens, and every other JWT the OP signs
 * besides ID Tokens and UserInfo responses. Kept on globalThis so a Server
 * Action signs with the same key the JWKS Route Handler publishes. A project
 * may put its own provider there before the first request (register() of
 * instrumentation.ts), as samples/nextjs-vercel does to rotate the key while
 * the server runs (OIDC Core 1.0 §10.1.1): put the new key first, keep the old
 * ones after it, and call invalidate() of createCachedSigningKeyProvider().
 */
const signingKeyProvider: SigningKeyProvider = (signingKeyRegistry.__oidcSigningKeyProvider ??=
  createCachedSigningKeyProvider(createEphemeralRs256KeyProvider(), 60_000));

/**
 * The options of the provider (OidcProviderOptions, app.ts). The enabled
 * features add options of their own to that type, and defaults of their own
 * to the settings (createProviderConfig() in config.ts).
 *
 * config — the jwks_uri of the clients (RFC 7591 §2):
 * OIDC_ALLOW_INSECURE_CLIENT_JWKS_URI=1 lets a jwks_uri use http and loopback
 * or private addresses (development only), and
 * OIDC_CLIENT_JWKS_URI_CACHE_TTL_SECONDS /
 * OIDC_CLIENT_JWKS_URI_REFETCH_INTERVAL_SECONDS replace how long keys without
 * max-age are kept and how often an unknown kid fetches the jwks_uri again
 * (0: every time).
 *
 * config — OAuth 2.0 beside OpenID Connect: OIDC_REQUIRE_OPENID_SCOPE=1 makes
 * the provider answer OpenID Connect requests only, so an authorization
 * request whose scope has no openid is invalid_scope (OIDC Core 1.0
 * §3.1.2.1). Left unset, such a request is accepted as an OAuth 2.0 request
 * (§3.1.2.2). The other settings of config.ts keep their defaults.
 *
 * signingKeyProvider — set idTokenSigningKeyProvider /
 * userinfoSigningKeyProvider beside it to sign ID Tokens or UserInfo
 * responses (OIDC Core 1.0 §5.3.2) with dedicated keys.
 *
 * To read the clients from somewhere else than db/, set clientResolver (and
 * clientKeyResolver); to send the fetches of the OP (the jwks_uri of a
 * client, a request_uri) through an egress proxy, set outboundFetch; to find
 * the browser session by another value of the request than the Cookie
 * header, add a member to SessionRequestInput (session.ts), take it out in
 * customSessionRequestInputOf() below and set sessionResolver to a resolver
 * that reads it.
 */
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

/**
 * 環境変数 `variable` の値（0 を含む 0 以上の整数）を、設定の `field` の秒数にしたオブジェクトを返し、整数でなければ `Error` を投げる。
 *
 * 環境変数がないか空のときは空のオブジェクトを返すので、config.ts の既定値がそのまま残る。
 *
 * @throws {Error} 値が 0 以上の整数として読めないとき
 */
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

/**
 * The database of db/ (--db): the clients, the users and every record the OP
 * keeps. createDatabase() of db/ opens the store of db/instance.ts on its
 * first use, not here at import, so `next build` does not open it.
 */
const database = createDatabase();

/** The stores of the authorization flows, on that database. */
export const stores = createProviderStores(database);

/**
 * このリクエストの OP の依存を組み立てて返し、署名鍵を使えなければ `undefined` を返す。
 *
 * 用途ごとの署名鍵の集合を `loadSigningKeys()`（`app.ts`）で読み込み、`createProviderDependencies()` に、`options`、ストア、`db/` のクライアントと一緒に渡す。
 * クライアントとその鍵は、`options` にリゾルバがあればそれを、なければ `db/` のものを使う。
 * `handle.ts` が、リクエストごとにこれを一度だけ呼び、返ったオブジェクトをエンドポイントに渡す。
 *
 * 署名鍵を読み込めないとき、または読み込んだ集合が署名に使えないとき（空の集合、強度の足りない鍵、区別できない `kid`、RS256 の鍵がない ID トークンの集合）は `undefined` を返す。
 * 鍵を使わないエンドポイントも、そのときは処理を始めない。
 * ルートハンドラは 503 で応答し（`serveRoute()`）、ページはエラー画面を描画する（`renderPage()`）。
 * それ以外の失敗（機能の `context` フックが投げたときなど）は、そのまま伝わる。
 *
 * @spec OIDC Core 1.0 §10.1
 */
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

/**
 * `Cookie` ヘッダーのほかにアプリが `SessionRequestInput`（session.ts）へ足した値を、リクエストから取り出して返す。
 *
 * 足した値が無いので、空のオブジェクトを返す。
 * `declare module` で `SessionRequestInput` に項目を足すと、この `return` が型検査で落ちる。
 * そのときは、足した項目をここでリクエストから取り出して返す。
 * 値を取り出して返すだけにし、検証や、ストアの参照は書かない（それはリゾルバがする）。同期の関数にする。
 * `Cookie` ヘッダーの値は、この関数によらず、必ずリゾルバへ渡る。
 */
export function customSessionRequestInputOf(_request: ProviderRequest): CustomSessionRequestInput {
  return {};
}

/**
 * The functions of the app that read the request (edge.ts): the mapper of the
 * authorization endpoint builds what the session resolver reads with them.
 */
export const edge: ProviderEdge = { customSessionRequestInputOf };

/**
 * Origins allowed to call the back-channel endpoints from a browser (CORS):
 * OIDC_CORS_ORIGINS, or the issuer itself. Discovery and JWKS are public.
 */
export const corsOrigins: string | readonly string[] = process.env.OIDC_CORS_ORIGINS ?? issuer;

/**
 * 要求された acr_values の最優先の値と pwd の amr を返し、要求がなければ undefined を返す。
 *
 * acr / amr of the tokens (OIDC Core 1.0 §2 / §3.1.2.1): the ID Token carries
 * both, and the access token the acr (RFC 9068 §2.2.1).
 *
 * As generated, it echoes the most-preferred requested acr_values entry back,
 * which is what the OIDF oidcc-ensure-request-with-acr-values-succeeds module
 * checks.
 * Without acr_values (or claims.id_token.acr.values) the tokens carry no acr.
 * A real deployment must map this to its actual authentication context instead
 * of trusting the request.
 */
export async function acrResolver({ requestedAcrValues }: Parameters<AcrResolver>[0]): ReturnType<AcrResolver> {
  const acr = selectPreferredAcr(requestedAcrValues);
  if (acr === undefined) return undefined;
  return { acr, amr: ['pwd'] };
}

/**
 * 一つの RS256 の鍵を返し続けるプロバイダを作る。
 *
 * 作るときに RS256 の鍵を一つ生成し、`getSigningKeys()` のたびに、その鍵だけを含む配列を返す。
 * 鍵はどこにも保存しないので、プロセスが終わると失われる。
 */
function createEphemeralRs256KeyProvider(): SigningKeyProvider {
  const keyPromise = generateSigningKey();
  return {
    async getSigningKeys(): Promise<SigningKey[]> {
      return [await keyPromise];
    },
  };
}

/**
 * 2048 ビットの RS256 の鍵ペアを生成して返す。
 *
 * 返す `SigningKey` には、秘密鍵と、公開鍵の JWK を入れる。
 * JWK の `alg` は `RS256`、`use` は `sig`、`kid` は環境変数 `OIDC_SIGNING_KEY_ID` の値（既定は `nextjs-rs256-key`）である。
 */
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
