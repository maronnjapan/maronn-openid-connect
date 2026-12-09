/**
 * The assembly of the provider: the options provider.ts sets, and the
 * functions that turn them into the dependencies of a request.
 *
 * provider.ts is the file to edit when wiring the OP into a project; it
 * hands its options and the values of the runtime (the signing keys, the
 * stores and the clients of db/) to createProviderDependencies() below. The
 * Route Handlers, the pages and the pipelines take the object it returns and
 * pass it to the steps, so nothing below them imports provider.ts.
 *
 * Next.js routes by the file system, so there is no router here: every
 * route.ts and page.tsx is its own entry.
 */
import {
  assertHasRs256Key,
  assertKeyStrength,
  assertKidStrategyConsistent,
  type AcrResolver,
  type ClientKeyResolver,
  type ClientResolver,
  type ConsentResolver,
  type JwkSet,
  type SigningKey,
  type SigningKeyProvider,
  type TokenClientResolver,
} from '@maronn-openid-connect/core';
import { createProviderConfig, type ProviderConfig } from './config';
import type { BaseProviderDependencies, ProviderDependencies } from './dependencies';
import { features } from './features/enabled';
import { applyContextOf } from './features/feature';
import { createStoreResolvers } from './resolvers';
import type { ProviderSessionResolver } from './session';
import type { ProviderStores } from './store';

/**
 * The options of the provider, set in provider.ts. A feature adds the options
 * it takes to this interface from its directory (`declare module '../../app'`)
 * and reads them in its context hook.
 */
export interface OidcProviderOptions {
  config?: Partial<ProviderConfig>;
  /**
   * Primary signing key provider. getSigningKeys() returns the registered
   * keys: the first one signs access tokens (JWT format), and every one is
   * published at the JWKS endpoint, so keep a rotated-out key after the new one
   * until the tokens it signed expire. Also used for ID Token / UserInfo
   * signing when their dedicated providers are not configured.
   * Must load keys from your secret store (an environment secret, a KMS, a
   * JWKS file).
   * Use createCachedSigningKeyProvider() to refresh the keys periodically.
   */
  signingKeyProvider: SigningKeyProvider;
  /**
   * Optional ID Token signing key provider.
   * If omitted, signingKeyProvider is used.
   * Useful when id_token_signed_response_alg differs from the access token
   * algorithm, or when you want to rotate ID Token keys independently.
   */
  idTokenSigningKeyProvider?: SigningKeyProvider;
  /**
   * Optional UserInfo JWT signing key provider.
   * If omitted, signingKeyProvider is used.
   * Useful when userinfo_signed_response_alg differs from other signing keys
   * (OIDC Core 1.0 Section 5.3.2).
   */
  userinfoSigningKeyProvider?: SigningKeyProvider;
  /** Clients to use instead of the clients of db/ (registerClient() in db/clients.ts). */
  clientResolver?: ClientResolver;
  tokenClientResolver?: TokenClientResolver;
  /**
   * The public keys each client registered, one purpose at a time
   * (ClientKeyResolver in core). The OP verifies signed Request Objects with
   * the keys of request_object.
   * Defaults to the keys registerClient() put into db/, read for each request.
   * Either way, a client that registered a jwksUri gets the keys of its
   * jwks_uri for the purposes of config.clientJwksUriPurposes
   * (client-jwks-uri.ts), and this resolver answers for every other client
   * and purpose.
   */
  clientKeyResolver?: ClientKeyResolver;
  /**
   * The fetch the OP sends its requests to URLs a client registered or sent
   * with: the jwks_uri of the clients (RFC 7591 §2, client-jwks-uri.ts), and
   * the request_uri of an authorization request (OIDC Core 1.0 §6.2, the
   * request-object feature). Defaults to globalThis.fetch. Pass a fetch that
   * goes through an egress proxy to keep the fetches away from the networks
   * of the OP: the destination checks see the host of a URL, not the
   * addresses its name resolves to.
   */
  outboundFetch?: typeof fetch;
  /**
   * Session resolver used for SSO / prompt=none / max_age
   * (OIDC Core 1.0 Section 3.1.2.1 / 3.1.2.3). It takes the values the edge
   * took out of the request (SessionRequestInput, session.ts: the Cookie
   * header and what customSessionRequestInputOf() of provider.ts added), not
   * the request itself.
   * Defaults to the cookie-based browser session resolver in resolvers.ts.
   */
  sessionResolver?: ProviderSessionResolver;
  /**
   * Consent resolver used by prompt=none to confirm prior consent without UI
   * (OIDC Core 1.0 Section 3.1.2.1).
   * Defaults to the consent store resolver in resolvers.ts.
   */
  consentResolver?: ConsentResolver;
  /**
   * acr / amr of the tokens (OIDC Core 1.0 §2 / §3.1.2.1 / RFC 9068 §2.2.1):
   * return the acr / amr your login satisfied for the acr values the client
   * requested. The ID Token carries both and the access token the acr.
   * Omit it to put the most preferred requested acr value (acr_values) into
   * both tokens, without amr (the resolve-acr-amr step of endpoints/token/).
   */
  acrResolver?: AcrResolver;
  /**
   * JWKS provider used to verify id_token_hint (OIDC Core 1.0 §3.1.2.2).
   * Omit to use the OP's own ID Token signing keys by default, so an ID Token
   * the OP issued can be presented back as id_token_hint without extra wiring.
   * Override only when hints are signed by a different key set.
   */
  jwksProvider?: () => Promise<JwkSet> | JwkSet;
}

/**
 * 署名鍵の集合を検証し、使えない集合なら例外を投げる。
 *
 * 次のどれかに当てはまると `Error` を投げる。
 * - 鍵が一つもない。
 * - 強度の足りない鍵がある（鍵長が 2048 ビット未満の RSA の鍵、楕円曲線が P-256、P-384、P-521 のどれでもない EC の鍵、RSA と EC 以外の鍵）。
 * - 鍵が二つ以上あるのに、`kid` が空の鍵か、`kid` が重複する鍵がある（RFC 7517 §4.5）。
 * - `requireRs256` が `true` なのに、RS256 の鍵がない（OIDC Core 1.0 §15.1）。
 *
 * @spec OIDC Core 1.0 §10.1
 */
export function validateSigningKeySet(
  keys: readonly SigningKey[],
  requireRs256 = false,
): void {
  // 鍵が一つもなければ投げる。
  // 新しいトークンには集合の最初の鍵で署名するので、鍵が少なくとも一つ要る。
  if (keys.length === 0) {
    throw new Error('Signing key set must contain at least one key');
  }
  assertKeyStrength(keys);
  assertKidStrategyConsistent(keys);
  if (requireRs256) {
    assertHasRs256Key(keys.map((key) => key.privateKey));
  }
}

/** The registered signing key sets of the provider, by what they sign. */
export interface ProviderSigningKeys {
  signingKeys: SigningKey[];
  idTokenSigningKeys: SigningKey[];
  userinfoSigningKeys: SigningKey[];
}

/**
 * The values of a request that need the execution environment (the database
 * connection of db/), which provider.ts builds and hands to
 * createProviderDependencies().
 */
export interface ProviderRuntime extends ProviderSigningKeys {
  /** The stores of the request: the stores of db/. */
  stores: ProviderStores;
  /** The registered clients: the `clientResolver` option, or the clients of db/. */
  clientResolver: ClientResolver;
  /** The public keys of the clients: the `clientKeyResolver` option, or the keys of db/. */
  clientKeyResolver: ClientKeyResolver;
}

/**
 * 用途ごとの署名鍵の集合を読み込み、検証して返す。
 *
 * 返すのは、汎用（`signingKeys`）、ID トークン用（`idTokenSigningKeys`）、UserInfo 用（`userinfoSigningKeys`）の三つの集合である。
 * 用途ごとのプロバイダが渡されていなければ、代わりに `signingKeyProvider` を使う。
 * プロバイダが投げたとき、または読み込んだ集合が `validateSigningKeySet()` の検証に通らないときは、その `Error` がそのまま伝わる。
 *
 * @spec OIDC Core 1.0 §10.1
 */
export async function loadSigningKeys(options: OidcProviderOptions): Promise<ProviderSigningKeys> {
  // 各プロバイダは、登録した鍵の集合を返す。
  // 新しいトークンには集合の最初の鍵で署名し、すべての鍵を JWKS エンドポイントで公開するので、ローテーションで外した鍵や別のアルゴリズムの鍵の署名も検証できる。
  const signingKeys = await options.signingKeyProvider.getSigningKeys();
  // 用途ごとのプロバイダが渡されていなければ、代わりに `signingKeyProvider` を使う。
  const idProvider = options.idTokenSigningKeyProvider ?? options.signingKeyProvider;
  const idTokenSigningKeys = await idProvider.getSigningKeys();
  const uiProvider = options.userinfoSigningKeyProvider ?? options.signingKeyProvider;
  const userinfoSigningKeys = await uiProvider.getSigningKeys();
  validateSigningKeySet(signingKeys);
  validateSigningKeySet(idTokenSigningKeys, true);
  validateSigningKeySet(userinfoSigningKeys);
  return { signingKeys, idTokenSigningKeys, userinfoSigningKeys };
}

/**
 * OP の依存を一つのオブジェクトに組み立てて返す。
 *
 * 入れるのは、設定、用途ごとの署名鍵の集合、ストア、ストアの上に作ったリゾルバ、クライアントのリゾルバ、各機能の `context` フックが返す値などである。
 * オプションでリゾルバが渡されていれば、既定のものの代わりにそれを使う。
 * クライアントの鍵のリゾルバはそのまま入れ、`jwks_uri` の扱いはエンドポイントが呼ぶ `getClientKeyResolver()` に置く。
 * 既定の認証と ID トークンの検証鍵も、使う側で型のあるストアと署名鍵から読む。
 *
 * 実行環境の値が要るもの（署名鍵、ストア、`db/` のクライアント）は `runtime` で受け取るので、この関数はリクエストも `provider.ts` も読まない。
 */
export async function createProviderDependencies(
  options: OidcProviderOptions,
  runtime: ProviderRuntime,
): Promise<ProviderDependencies> {
  const { stores, clientResolver } = runtime;
  const storeResolvers = createStoreResolvers(stores);

  const deps: BaseProviderDependencies = {
    // 用途ごとに、登録された鍵の集合を入れる。
    signingKeys: runtime.signingKeys,
    idTokenSigningKeys: runtime.idTokenSigningKeys,
    userinfoSigningKeys: runtime.userinfoSigningKeys,

    config: createProviderConfig(options.config),
    clientResolver,
    // `tokenClientResolver` が渡されていなければ、`clientResolver` をクライアント認証にも使う。
    // `db/` のリゾルバは両方のインターフェースを満たす。`clientResolver` だけを渡すアプリも、認証に使う情報を含むクライアントを返す。
    tokenClientResolver: options.tokenClientResolver ?? (clientResolver as ClientResolver & TokenClientResolver),
    clientKeyResolver: runtime.clientKeyResolver,
    outboundFetch: options.outboundFetch,
    stores,
    transactionStore: stores.transactionStore,
    authCodeStore: stores.authCodeStore,
    accessTokenStore: stores.accessTokenStore,
    refreshTokenStore: stores.refreshTokenStore,
    authSessionStore: stores.authSessionStore,
    browserSessionStore: stores.browserSessionStore,
    userStore: stores.userStore,
    // private_key_jwt のクライアントアサーションの使用済みの `jti`（client-auth.ts。OIDC Core 1.0 §9）。
    clientAssertionJtiStore: stores.clientAssertionJtiStore,
    authCodeResolver: storeResolvers.authorizationCodeResolver,
    accessTokenResolver: storeResolvers.accessTokenResolver,
    userClaimsResolver: storeResolvers.userClaimsResolver,
    refreshTokenResolver: storeResolvers.refreshTokenResolver,
    authenticationSessionResolver: storeResolvers.authenticationSessionResolver,

    // `acrResolver` が渡されていれば入れる。
    // 渡されていなければ、トークンエンドポイントは、要求された `acr_values` のうち最も優先されるものをトークンに入れる。
    ...(options.acrResolver ? { acrResolver: options.acrResolver } : {}),
    // `id_token_hint` を検証する JWKS のプロバイダを入れる。
    // 渡されていなければ OP 自身の ID トークンの署名鍵を使うので、OP が発行した ID トークンを `id_token_hint` として検証できる（OIDC Core 1.0 §3.1.2.2）。
    jwksProvider: options.jwksProvider,
    // セッションと同意のリゾルバを入れる。
    // 渡されていなければ、Cookie のセッションとストアの同意を読む既定のリゾルバを使うので、設定しなくても `prompt=none`、`max_age`、SSO が動く（OIDC Core 1.0 §3.1.2.1、§3.1.2.3）。
    sessionResolver: options.sessionResolver ?? storeResolvers.sessionResolver,
    consentResolver: options.consentResolver ?? storeResolvers.consentResolver,
  };

  // 各機能が自分のステップのために加える値を、`features/enabled.ts` の順に重ねる。
  return applyContextOf(features, { deps, options, stores });
}
