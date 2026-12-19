/**
 * Identity Assertion Authorization Grant (ID-JAG) の受領 — リソース AS 側
 * draft-ietf-oauth-identity-assertion-authz-grant-04 §4.4 / RFC 7523 §2.1・§3 / RFC 7521 §5.2
 *
 * Experimental: このモジュールの API は安定していない。破壊的変更があり得る。
 *
 * トークンエンドポイントの `urn:ietf:params:oauth:grant-type:jwt-bearer` grant を
 * 処理する。信頼設定済みの外部 IdP が署名した ID-JAG（`typ: oauth-id-jag+jwt`）
 * だけを assertion として受け、検証のうえアクセストークンの発行素材を求める。
 * 素の RFC 7523 assertion（他の typ）は受けない（仕様の非目標）。
 *
 * トークンの発行・保存は行わない。呼び出し側（生成コード）が core の
 * `buildAccessTokenAudience` / `buildAccessTokenPayload` / `AccessTokenIssuer` /
 * `accessTokenStore` と組み合わせる（token-exchange 機能と同じ分担）。
 *
 * JWS の検証は Web Crypto API による自前実装で、鍵は必ず注入された信頼 IdP の
 * JWKS から選ぶ。assertion の内容（jku ヘッダなど）から鍵の取得先を決める
 * 経路は存在しない（RFC 8725 §3.1 / SSRF 対策）。ネットワーク取得（jwks_uri）は
 * 本モジュールの責務ではなく、生成コード側で解決してから渡す。
 */
import type { webcrypto } from 'node:crypto';
import {
  extractAlgorithmParamsFromJwk,
  isPublicTokenClient,
  type AccessTokenInfo,
  type Jwk,
  type JwkSet,
  type TokenClientInfo,
} from '../internal/index.js';
import {
  ASSERTION_UNTRUSTED_DESCRIPTION,
  IdJagError,
} from './errors.js';
import { ID_JAG_JWT_TYP, type IdJagActor } from './issue-id-jag.js';

/** RFC 7523 §2.1: JWT authorization grant の grant type 識別子。 */
export const JWT_BEARER_GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:jwt-bearer';

/**
 * Clock skew 許容の既定値（秒）。
 * RFC 8725 §3.8: leeway は数分以内に留める。core の ID トークン検証と同じ 60 秒。
 */
export const DEFAULT_ASSERTION_CLOCK_SKEW_SEC = 60;

/**
 * 信頼する IdP の解決済みエントリ。
 *
 * `jwks` は検証時点で手元にある JWK セット（インライン設定、または生成コードが
 * jwks_uri から取得してキャッシュしたもの）。issuer は RFC 8414 §2 の issuer
 * identifier で、assertion の `iss` と byte-exact に比較される。
 */
export interface IdJagTrustedIdentityProvider {
  issuer: string;
  jwks: JwkSet;
}

/** 検証済みの jwt-bearer リクエストパラメータ。 */
export interface ParsedIdJagRedemptionParams {
  assertion: string;
  /** 空白区切りの要求 scope。省略時は undefined（ID-JAG の scope を継承する） */
  scope?: string;
}

/** 検証を通過した ID-JAG のペイロード（draft §3.1）。 */
export interface IdJagAssertionPayload {
  iss: string;
  sub: string;
  aud: string | string[];
  client_id: string;
  jti: string;
  exp: number;
  iat: number;
  scope?: string;
  /** RFC 8707 のリソース識別子。単一 URI または URI 配列（draft §3.1） */
  resource?: string | string[];
  auth_time?: number;
  acr?: string;
  amr?: string[];
  /** RFC 8693 §4.1 / draft §3.1 OPTIONAL: subject の代理として振る舞う actor */
  act?: IdJagActor;
}

/**
 * 発行素材。生成コードはこれを core の `buildAccessTokenAudience` /
 * `buildAccessTokenPayload` / `AccessTokenIssuer.issue` / `accessTokenStore.set` へ流す。
 */
export interface IdJagRedemptionGrant {
  /** ID-JAG の sub をそのままローカル subject として使う（JIT 対応は非目標） */
  subject: string;
  /** redemption を要求した認証済みクライアント（= ID-JAG の client_id） */
  clientId: string;
  /** 実効 scope（ID-JAG の scope から offline_access を除去し、要求で縮小した値） */
  scope: string[];
  /** ID-JAG の resource クレーム。core の `buildAccessTokenAudience` の `requested` へ渡す */
  requestedResources?: string[];
  /**
   * 発行するアクセストークンの有効期間（秒）。設定値をそのまま使い、ID-JAG の
   * 残存期間で cap しない（draft §4.4.3: アクセストークン失効後は同じ ID-JAG を
   * 再提示して再取得する設計で、grant はトークンより短命でよい）。
   */
  expiresIn: number;
  /** ID-JAG を発行した IdP の issuer（監査ログとストアメタデータ用） */
  idpIssuer: string;
  /** ID-JAG の jti（ログ相関用。リプレイ拒否には使わない） */
  jti: string;
  authTime?: number;
  acr?: string;
  amr?: string[];
  /**
   * ID-JAG の act claim。存在する場合、生成コードは発行するアクセストークンの
   * payload と store メタデータの両方へ `act` として引き継ぐ（RFC 8693 §4.1 の
   * 意味論を下流に保つ。黙って落とすと actor の記録が消え、委譲が impersonation に
   * 化ける — draft §9.7 が警告する方向の劣化）。
   */
  actor?: IdJagActor;
}

/**
 * redemption で発行したアクセストークンの store metadata。
 *
 * core の `AccessTokenInfo` と同じ形の {@link AccessTokenInfo} に `act` を加えた構造的拡張。act 付き ID-JAG から
 * 発行したトークンをこの形で保存すると、introspection や後続処理が actor の記録を
 * 参照できる（core は無変更のまま。token-exchange 機能の同名パターンと同型）。
 */
export type IdJagAccessTokenInfo = AccessTokenInfo & {
  act?: IdJagActor;
};

/** ID-JAG redemption 処理のコンテキスト。 */
export interface IdJagRedemptionContext {
  /** フォームボディのパラメータ（application/x-www-form-urlencoded） */
  params: Record<string, string>;
  /** 認証済みクライアント（分岐前の共有認証パイプラインが解決したもの） */
  client: TokenClientInfo;
  /** 自 OP（リソース AS）の issuer。assertion の期待 aud であり、自己発行拒否の基準 */
  issuer: string;
  /** 信頼する IdP のリスト（JWKS 解決済み）。既定は空（安全側） */
  identityProviders: IdJagTrustedIdentityProvider[];
  /** 設定上のアクセストークン有効期間（秒） */
  configuredExpiresIn: number;
  /** 現在時刻。テストと決定的な期限計算のために注入できる */
  now?: Date;
  /** exp / iat / nbf 判定の leeway（秒）。既定 60 */
  clockSkewToleranceSec?: number;
}

/**
 * RFC 7515 が「鍵を外部から取得するための情報源」として定義する JOSE Header
 * フィールド。鍵は事前登録済みの信頼 IdP の JWKS からだけ選ぶため、受信 JWS に
 * 含まれていたら即拒否する（RFC 8725 §3.1: SSRF と任意公開鍵差し替えの防止）。
 */
const FORBIDDEN_KEY_HEADERS = ['jku', 'x5u', 'jwk', 'x5c'] as const;

/**
 * `jwt-bearer` を使えないクライアントなら例外を投げる。
 *
 * クライアントの `grantTypes` に `jwt-bearer` のグラントタイプ（`urn:ietf:params:oauth:grant-type:jwt-bearer`）がないとき、またはパブリッククライアントのときに、`unauthorized_client` の {@link IdJagError} を投げる。
 *
 * RFC 7521 §4.1 は、アサーションを認可グラントとして使うときのクライアント認証を必須としていない。
 * 一方、ID-JAG draft §4.4.1 は ID-JAG の `client_id` クレームがリクエストで認証したクライアントと一致することを求め（MUST）、§9.1 はコンフィデンシャルクライアントに限ることを推奨（SHOULD）している。
 * この機能は、それをパブリッククライアントの拒否まで強めている（発行側と同じ設計上の判断）。
 *
 * @throws {IdJagError} `unauthorized_client`: `jwt-bearer` のグラントタイプが登録されていないとき、またはパブリッククライアントのとき
 * @spec ID-JAG draft §4.4.1
 * @spec ID-JAG draft §9.1
 */
export function authorizeIdJagRedemptionClient(client: TokenClientInfo): void {
  // `grantTypes` が登録されていなければ、`['authorization_code']` として扱う（RFC 7591 §2）。
  // そのため、ID-JAG を引き換えられるのは、`jwt-bearer` の URN を明示的に登録したクライアントだけである。
  const grantTypes = client.grantTypes ?? ['authorization_code'];
  if (!grantTypes.includes(JWT_BEARER_GRANT_TYPE)) {
    throw new IdJagError(
      'unauthorized_client',
      'The client is not authorized to use the jwt-bearer grant type',
    );
  }
  if (isPublicTokenClient(client)) {
    throw new IdJagError(
      'unauthorized_client',
      'Public clients are not allowed to use the jwt-bearer grant type',
    );
  }
}

/**
 * `jwt-bearer` のパラメータを検証し、必要な値を返す。
 *
 * `assertion` がないとき、または `authorization_details` があるときは、`invalid_request` の {@link IdJagError} を投げる。
 * パラメータの値は前後の空白を取り除いて使い、空文字列や空白だけの値は、送られなかったものとして扱う。
 *
 * @throws {IdJagError} `invalid_request`: `assertion` がないとき、または `authorization_details` があるとき
 * @spec RFC 7523 §2.1
 */
export function parseIdJagRedemptionParams(
  params: Record<string, string>,
): ParsedIdJagRedemptionParams {
  const assertion = optional(params['assertion']);
  if (assertion === undefined) {
    throw new IdJagError('invalid_request', 'assertion is required');
  }

  // `authorization_details`（RFC 9396）には対応していないので、発行側と同じく明示的に拒否する（この機能の対象外）。
  if (optional(params['authorization_details']) !== undefined) {
    throw new IdJagError(
      'invalid_request',
      'authorization_details is not supported for the jwt-bearer grant',
    );
  }

  return {
    assertion,
    scope: optional(params['scope']),
  };
}

/**
 * アサーションの ID-JAG を検証し、ペイロードを返す。
 *
 * RFC 7521 §5.2 の一般的な規則に加えて、ID-JAG draft §4.4.1 の処理の規則を、次の順に確かめる。
 * 1. コンパクト形式の JWS として、構造が正しいこと。
 * 2. `typ` が `oauth-id-jag+jwt` であること（RFC 8725 §3.11 の明示的な型付け）。
 *    RFC 7515 §4.1.9 に従い、`application/` の接頭辞と、大文字と小文字の違いは許す。
 * 3. `alg` があり、`none` でないこと。
 *    外部から鍵を取得するヘッダー（`jku`、`x5u`、`jwk`、`x5c`）がないこと。
 * 4. `iss` が信頼する IdP のどれかと一致し、この OP の `issuer` とは異なること。
 *    同じドメインの中で、ID-JAG をアクセストークンに引き換えないためである（ID-JAG draft §9.3）。
 * 5. 署名が、その IdP の JWKS で検証できること。
 *    ヘッダーに `kid` があれば `kid` が一致する鍵を、なければ `alg` が一致する鍵を順に試し、鍵の `alg` がヘッダーの `alg` と違う鍵は使わない（core の ID トークンの検証と同じ規則）。
 * 6. `aud` がこの OP の `issuer` と一致すること。
 *    文字列か、要素が一つの配列だけを許し、要素が二つ以上ならオーディエンスの注入として拒否する（ID-JAG draft §4.4.1 の MUST）。
 * 7. `exp`、`iat`、`nbf`（あるとき）が、許容する時刻のずれ（`clockSkewToleranceSec`、既定は 60 秒）の範囲で妥当であること。
 * 8. `jti` と `sub` が、空でない文字列であること。
 * 9. `client_id` が、認証したクライアントと一致すること（ID-JAG draft §4.4.1 の MUST）。
 *    盗まれた ID-JAG を、別のクライアントが引き換えられないようにする。
 * 10. `scope` があれば文字列で、`resource` があれば文字列か文字列の配列であること。
 * 11. `act` があれば、`sub` を持つ正しい入れ子の形であること。
 *
 * `iss` を信頼していないときと署名が正しくないときは、同じ固定の説明（{@link ASSERTION_UNTRUSTED_DESCRIPTION}）を返し、信頼する IdP のリストをレスポンスから探られないようにする。
 * それ以外の失敗の説明には、クライアントが手元のアサーションから自分で確かめられる内容だけを書く。
 *
 * `jti` によるリプレイの拒否はしない。
 * ID-JAG draft §4.4.3 は、有効期間内に同じ ID-JAG を再び提示すること（リフレッシュトークンの代わり）を想定している。
 * 再提示を許す代わりに、クライアント認証と `client_id` の一致で ID-JAG を使えるクライアントを限り、短い `exp` で使える期間を限る。
 *
 * @throws {IdJagError} `invalid_grant`: 上のどれかを満たさないとき
 * @spec RFC 7521 §5.2
 * @spec ID-JAG draft §4.4.1
 * @spec ID-JAG draft §9.3
 */
export async function verifyIdJagAssertion(options: {
  assertion: string;
  issuer: string;
  clientId: string;
  identityProviders: IdJagTrustedIdentityProvider[];
  now?: Date;
  clockSkewToleranceSec?: number;
}): Promise<IdJagAssertionPayload> {
  const leeway = options.clockSkewToleranceSec ?? DEFAULT_ASSERTION_CLOCK_SKEW_SEC;

  const parts = options.assertion.split('.');
  if (parts.length !== 3) {
    throw invalidAssertion('The provided assertion is not a valid JWS compact serialization');
  }
  const [headerB64, payloadB64, signatureB64] = parts as [string, string, string];

  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = parseBase64UrlJson(headerB64);
    payload = parseBase64UrlJson(payloadB64);
  } catch {
    throw invalidAssertion('The provided assertion is not a valid JWS compact serialization');
  }

  // `typ` が ID-JAG でなければ拒否し、ID トークンなど、ほかの JWT の流用（トークンの取り違え）を防ぐ（ID-JAG draft §4.4.1、RFC 8725 §3.11）。
  if (!isIdJagTyp(header['typ'])) {
    throw invalidAssertion(`The assertion typ must be ${ID_JAG_JWT_TYP}`);
  }

  const headerAlg = typeof header['alg'] === 'string' ? header['alg'] : undefined;
  if (!headerAlg || headerAlg === 'none') {
    throw invalidAssertion('The assertion alg is missing or "none"');
  }
  for (const field of FORBIDDEN_KEY_HEADERS) {
    if (field in header) {
      throw invalidAssertion(`The assertion JOSE header contains unsupported field: ${field}`);
    }
  }

  const iss = payload['iss'];
  if (typeof iss !== 'string' || iss.length === 0) {
    throw invalidAssertion(ASSERTION_UNTRUSTED_DESCRIPTION);
  }
  // この OP 自身が発行した ID-JAG は、信頼する IdP のリストの設定にかかわらず拒否する（ID-JAG draft §9.3）。
  // 自分で引き換えると、SSO 用のアサーションを、同じドメインの中のアクセストークンに変える抜け道になる。
  if (iss === options.issuer) {
    throw invalidAssertion(
      'An assertion issued by this authorization server cannot be redeemed here',
    );
  }
  const identityProvider = options.identityProviders.find((idp) => idp.issuer === iss);
  if (identityProvider === undefined) {
    throw invalidAssertion(ASSERTION_UNTRUSTED_DESCRIPTION);
  }

  // 検証に使う鍵の候補を選ぶ。
  // ヘッダーに `kid` があれば `kid` が一致する鍵を、なければ `alg` が一致する鍵を候補にする（core の `validateIdTokenHint()` と同じ規則）。
  // 鍵の `alg` がヘッダーの `alg` と違う候補は、検証せずに飛ばす（RFC 7515 §4.1.1 の、鍵ごとに `alg` を固定する規則）。
  const headerKid = typeof header['kid'] === 'string' ? header['kid'] : undefined;
  const candidates = headerKid
    ? identityProvider.jwks.keys.filter((key) => key.kid === headerKid)
    : identityProvider.jwks.keys.filter((key) => key.alg === headerAlg);

  const signingInput = `${headerB64}.${payloadB64}`;
  let signatureValid = false;
  for (const jwk of candidates) {
    if (jwk.alg !== headerAlg) {
      continue;
    }
    if (await verifySignature(signingInput, signatureB64, jwk)) {
      signatureValid = true;
      break;
    }
  }
  if (!signatureValid) {
    // 鍵が見つからないときも、署名が壊れているときも、同じ説明で拒否し、信頼の設定を探られないようにする。
    throw invalidAssertion(ASSERTION_UNTRUSTED_DESCRIPTION);
  }

  // `aud` がこの OP の `issuer` と一致することを確かめる（ID-JAG draft §4.4.1）。
  // 文字列か、要素が一つの配列だけを許す。
  const aud = payload['aud'];
  const audMatches =
    aud === options.issuer ||
    (Array.isArray(aud) && aud.length === 1 && aud[0] === options.issuer);
  if (!audMatches) {
    throw invalidAssertion('The assertion audience does not match this authorization server');
  }

  const nowSeconds = Math.floor((options.now ?? new Date()).getTime() / 1000);
  const exp = payload['exp'];
  if (typeof exp !== 'number') {
    throw invalidAssertion('The assertion is missing an exp claim');
  }
  if (exp + leeway < nowSeconds) {
    throw invalidAssertion('The assertion has expired');
  }
  const iat = payload['iat'];
  if (typeof iat !== 'number') {
    throw invalidAssertion('The assertion is missing an iat claim');
  }
  if (iat > nowSeconds + leeway) {
    throw invalidAssertion('The assertion iat is in the future');
  }
  const nbf = payload['nbf'];
  if (nbf !== undefined) {
    if (typeof nbf !== 'number' || nbf > nowSeconds + leeway) {
      throw invalidAssertion('The assertion is not yet valid');
    }
  }

  const jti = payload['jti'];
  if (typeof jti !== 'string' || jti.length === 0) {
    throw invalidAssertion('The assertion is missing a jti claim');
  }
  const sub = payload['sub'];
  if (typeof sub !== 'string' || sub.length === 0) {
    throw invalidAssertion('The assertion is missing a sub claim');
  }

  // `client_id` クレームが、リクエストで認証したクライアントと一致することを確かめる（ID-JAG draft §4.4.1 の MUST）。
  // ID-JAG の発行を受けたクライアント以外が、その ID-JAG を引き換えられないようにする。
  const clientId = payload['client_id'];
  if (typeof clientId !== 'string' || clientId.length === 0) {
    throw invalidAssertion('The assertion is missing a client_id claim');
  }
  if (clientId !== options.clientId) {
    throw invalidAssertion('The assertion client_id does not match the authenticated client');
  }

  const scope = payload['scope'];
  if (scope !== undefined && typeof scope !== 'string') {
    throw invalidAssertion('The assertion scope claim must be a string');
  }

  const resource = payload['resource'];
  if (
    resource !== undefined &&
    typeof resource !== 'string' &&
    !(Array.isArray(resource) && resource.every((value) => typeof value === 'string'))
  ) {
    throw invalidAssertion('The assertion resource claim must be a string or an array of strings');
  }

  const authTime = typeof payload['auth_time'] === 'number' ? payload['auth_time'] : undefined;
  const acr = typeof payload['acr'] === 'string' ? payload['acr'] : undefined;
  const amr =
    Array.isArray(payload['amr']) && payload['amr'].every((value) => typeof value === 'string')
      ? (payload['amr'] as string[])
      : undefined;

  // `act`（ID-JAG draft §3.1 の OPTIONAL、RFC 8693 §4.1）があれば、形を検証してそのまま引き継ぐ。
  // 黙って捨てるとアクターの記録が消え、委譲がなりすましに見えてしまうので、形の分からない値は拒否する。
  const act = payload['act'];
  if (act !== undefined && !isValidActorChain(act)) {
    throw invalidAssertion('The assertion act claim is malformed');
  }

  return {
    iss,
    sub,
    aud: aud as string | string[],
    client_id: clientId,
    jti,
    exp,
    iat,
    ...(scope === undefined ? {} : { scope }),
    ...(resource === undefined ? {} : { resource: resource as string | string[] }),
    ...(authTime === undefined ? {} : { auth_time: authTime }),
    ...(acr === undefined ? {} : { acr }),
    ...(amr === undefined ? {} : { amr }),
    ...(act === undefined ? {} : { act: act as IdJagActor }),
  };
}

/**
 * 要求された `scope` を検証し、発行する `scope` を返す。
 *
 * 許可する上限は、ID-JAG の `scope` クレーム（IdP が許可した範囲）である。
 * ID-JAG draft §4.4.1 は、リソース側の認可サーバーが、それをさらに一部に絞ることを認めている。
 * `scope` が要求されていれば、要求された値がすべて上限の中にあるときだけその値（重複を除いたもの）を返し、上限にない値があれば `invalid_scope` の {@link IdJagError} を投げる。
 * 要求されていなければ、上限をそのまま返す。
 *
 * `offline_access` は、上限から常に取り除く。
 * `jwt-bearer` グラントではリフレッシュトークンを発行しない（ID-JAG draft §4.4.3 の SHOULD NOT。ID-JAG を再び提示することで代わりにする）ので、`scope` に残すと、同意していない長期のアクセスを示すことになるためである。
 *
 * @returns 発行するアクセストークンの `scope`
 * @throws {IdJagError} `invalid_scope`: 上限にない値を要求したとき
 * @spec ID-JAG draft §4.4.1
 * @spec ID-JAG draft §4.4.3
 */
export function resolveIdJagGrantScope(
  requestedScope: string | undefined,
  assertionScope: string | undefined,
): string[] {
  const granted = splitScope(assertionScope).filter((value) => value !== 'offline_access');
  const requested = splitScope(requestedScope);
  if (requested.length === 0) {
    return granted;
  }
  for (const value of requested) {
    if (!granted.includes(value)) {
      throw new IdJagError(
        'invalid_scope',
        'The requested scope exceeds the scope of the assertion',
      );
    }
  }
  return requested;
}

/**
 * 引き換えのリクエストを検証し、発行に必要な値を返す。
 *
 * 設定の確認、クライアントの確認、パラメータの検証、アサーションの検証、`scope` の決定を、この順に行う。
 * 返す値の `subject`、`idpIssuer`、`jti`、`authTime`、`acr`、`amr`、`actor` は ID-JAG から引き継ぎ、`requestedResources` には ID-JAG の `resource` クレームを配列にして入れる。
 * `expiresIn` には設定の値（`configuredExpiresIn`）をそのまま入れ、ID-JAG の残りの有効期間では短くしない。
 *
 * トークンの発行、保存、レスポンスの組み立ては行わない。
 * 呼び出し側が、返した値を core の発行の処理と組み合わせる。
 * この引き換えでは、ID トークンとリフレッシュトークンを発行しない。
 * `jwt-bearer` は OIDC の認証のフローではなく、リフレッシュトークンは ID-JAG draft §4.4.3 で発行しないよう推奨されている（SHOULD NOT）ためである。
 *
 * @throws {IdJagError} どれかの検証に失敗したとき
 * @throws {RangeError} `configuredExpiresIn` が正の整数でないとき（設定の誤り）
 * @spec ID-JAG draft §4.4
 */
export async function processIdJagRedemptionRequest(
  context: IdJagRedemptionContext,
): Promise<IdJagRedemptionGrant> {
  if (!Number.isInteger(context.configuredExpiresIn) || context.configuredExpiresIn <= 0) {
    throw new RangeError(
      `configuredExpiresIn must be a positive integer, received ${context.configuredExpiresIn}`,
    );
  }

  // リクエストの検証では、クライアントが `jwt-bearer` を使えるかを最初に確かめる。
  // 使えないクライアントには、アサーションが有効であるかどうかも判定させず、推測する手がかりを与えない。
  authorizeIdJagRedemptionClient(context.client);

  const parsed = parseIdJagRedemptionParams(context.params);

  const assertion = await verifyIdJagAssertion({
    assertion: parsed.assertion,
    issuer: context.issuer,
    clientId: context.client.clientId,
    identityProviders: context.identityProviders,
    ...(context.now === undefined ? {} : { now: context.now }),
    ...(context.clockSkewToleranceSec === undefined
      ? {}
      : { clockSkewToleranceSec: context.clockSkewToleranceSec }),
  });

  const scope = resolveIdJagGrantScope(parsed.scope, assertion.scope);

  const requestedResources =
    assertion.resource === undefined
      ? undefined
      : typeof assertion.resource === 'string'
        ? [assertion.resource]
        : [...assertion.resource];

  return {
    subject: assertion.sub,
    clientId: context.client.clientId,
    scope,
    ...(requestedResources === undefined ? {} : { requestedResources }),
    expiresIn: context.configuredExpiresIn,
    idpIssuer: assertion.iss,
    jti: assertion.jti,
    ...(assertion.auth_time === undefined ? {} : { authTime: assertion.auth_time }),
    ...(assertion.acr === undefined ? {} : { acr: assertion.acr }),
    ...(assertion.amr === undefined ? {} : { amr: assertion.amr }),
    ...(assertion.act === undefined ? {} : { actor: assertion.act }),
  };
}

/**
 * 前後の空白を除いた値か、`undefined` を返す。
 *
 * `value` が `undefined` のときと、前後の空白を除くと空文字列になるときは、`undefined`（指定なし）を返す。
 */
function optional(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

/**
 * `scope` の文字列を値の配列に分けて返す。
 *
 * 空白（タブや改行を含む）で区切り、空の要素を除き、重複は最初に現れた順で一つずつ残す。
 * `scope` が `undefined` なら、空の配列を返す。
 */
function splitScope(scope: string | undefined): string[] {
  if (scope === undefined) return [];
  return [...new Set(scope.split(/\s+/).filter((value) => value.length > 0))];
}

/**
 * `invalid_grant` のエラーを作って返す。
 *
 * `description` を説明（`error_description`）にした `invalid_grant` の {@link IdJagError} を作り、投げずに返す。
 * アサーションの不備は `invalid_grant` で返す（RFC 7521 §4.1）。
 *
 * @spec RFC 7521 §4.1
 */
function invalidAssertion(description: string): IdJagError {
  return new IdJagError('invalid_grant', description);
}

/**
 * `act` クレームの形が正しければ true を返す。
 *
 * 値がオブジェクト（配列と `null` は除く）で、`sub` が空でない文字列であり、入れ子の `act` があればそれも同じ形であるとき、true を返す（RFC 8693 §4.1）。
 * 入れ子は、一番外側が現在のアクター、一番内側が最も古いアクターになる連鎖を表す。
 *
 * @spec RFC 8693 §4.1
 */
function isValidActorChain(value: unknown): value is IdJagActor {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const actor = value as { sub?: unknown; act?: unknown };
  if (typeof actor.sub !== 'string' || actor.sub.length === 0) {
    return false;
  }
  if (actor.act !== undefined && !isValidActorChain(actor.act)) {
    return false;
  }
  return true;
}

/**
 * `typ` が ID-JAG の値なら true を返す。
 *
 * 文字列を小文字にしてから、`oauth-id-jag+jwt` か `application/oauth-id-jag+jwt` と一致するかで判定し、文字列でない値には false を返す。
 * RFC 7515 §4.1.9 では、`typ` は大文字と小文字を区別せずに解釈し、`application/` の接頭辞は省略した形と同じに扱うためである。
 *
 * @spec RFC 7515 §4.1.9
 */
function isIdJagTyp(typ: unknown): boolean {
  if (typeof typ !== 'string') return false;
  const normalized = typ.toLowerCase();
  return normalized === ID_JAG_JWT_TYP || normalized === `application/${ID_JAG_JWT_TYP}`;
}

/**
 * base64url の JSON を解析してオブジェクトを返す。
 *
 * 空文字列、英数字と `-`、`_` 以外の文字（パディングの `=` を含む）を含む値、JSON のオブジェクトとして解析できない値（配列や `null` など）には、例外を投げる。
 */
function parseBase64UrlJson(segment: string): Record<string, unknown> {
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) {
    throw new Error('invalid base64url');
  }
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('not a JSON object');
  }
  return parsed as Record<string, unknown>;
}

/**
 * base64url の文字列を復号し、`ArrayBuffer` で返す。
 *
 * パディングのない base64url を受け取り、空文字列には空の `ArrayBuffer` を返す。
 *
 * @throws {Error} base64url で使わない文字（`+`、`/`、`=`、空白など）を含むとき
 * @throws {DOMException} `InvalidCharacterError`: 長さを 4 で割ると 1 余り、復号できないとき
 */
function base64UrlToArrayBuffer(segment: string): ArrayBuffer {
  if (!/^[A-Za-z0-9_-]*$/.test(segment)) {
    throw new Error('invalid base64url');
  }
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * 一つの JWK で署名を検証し、正しければ true を返す。
 *
 * 検証の方式は、読み込んだ鍵のアルゴリズムから決める。
 * RSA の鍵は RSASSA-PKCS1-v1_5 で、ECDSA の鍵は曲線に合うハッシュ（P-256 なら SHA-256、P-384 なら SHA-384、それ以外は SHA-512）で検証する（core の署名の検証と同じ規則）。
 *
 * 署名を復号できないとき、鍵を読み込めないとき、どちらの方式でもない鍵のとき、署名が一致しないときは、すべて false を返す。
 * 呼び出し側は次の候補の鍵を試し、どの鍵でも検証できなければ固定の説明で拒否する。
 */
async function verifySignature(
  signingInput: string,
  signatureB64: string,
  jwk: Jwk,
): Promise<boolean> {
  let signature: ArrayBuffer;
  try {
    signature = base64UrlToArrayBuffer(signatureB64);
  } catch {
    return false;
  }

  try {
    const algParams = extractAlgorithmParamsFromJwk(jwk as webcrypto.JsonWebKey);
    const publicKey = await crypto.subtle.importKey(
      'jwk',
      jwk as webcrypto.JsonWebKey,
      algParams,
      false,
      ['verify'],
    );

    const algorithm = publicKey.algorithm;
    let verifyParams: webcrypto.AlgorithmIdentifier | webcrypto.EcdsaParams;
    if (algorithm.name === 'RSASSA-PKCS1-v1_5') {
      verifyParams = { name: 'RSASSA-PKCS1-v1_5' };
    } else if (algorithm.name === 'ECDSA' && 'namedCurve' in algorithm) {
      const namedCurve = (algorithm as webcrypto.EcKeyAlgorithm).namedCurve;
      const hash =
        namedCurve === 'P-256' ? 'SHA-256' : namedCurve === 'P-384' ? 'SHA-384' : 'SHA-512';
      verifyParams = { name: 'ECDSA', hash };
    } else {
      return false;
    }

    return await crypto.subtle.verify(
      verifyParams,
      publicKey,
      signature,
      new TextEncoder().encode(signingInput),
    );
  } catch {
    return false;
  }
}
