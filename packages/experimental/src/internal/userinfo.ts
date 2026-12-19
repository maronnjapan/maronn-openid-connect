/**
 * core の `userinfo.ts` から、experimental の関数の引数と戻り値の型を、同じ形で写した。
 *
 * experimental は core を import しないので、使う関数と型の写しを持つ（`packages/experimental/README.md`）。
 * core のこれらを直したときは、ここも同じように直すかを確かめる。
 */

/**
 * アクセストークン情報
 *
 * iat / audience / issuer / jti は RFC 7662 (Token Introspection) の active=true
 * レスポンスに含めるためのフィールド。すべて optional で、未設定の場合は
 * イントロスペクションレスポンスから当該クレームを省略する。
 */
export interface AccessTokenInfo {
  sub: string;
  scope: string[];
  clientId: string;
  expiresAt: number;
  /**
   * 認可付与の一意識別子（任意）。
   * 認可コード再利用検知時に同 grantId のトークンをまとめて失効するためのキー。
   * UserInfo 検証ロジック自体では参照しないが、ストア metadata に保存しておくと
   * 認可サーバ側からトークン失効に利用できる。
   */
  grantId?: string;
  /** 発行時刻（Unix epoch 秒）。RFC 7662 の iat に対応 */
  iat?: number;
  /**
   * RFC 7519 §4.1.5 / RFC 7662 §2.2: "not before"（Unix epoch 秒）。
   * この時刻より前のトークンは未だ有効ではない。JWT / Opaque を問わず保存しておくと、
   * イントロスペクションが nbf を検証（未来なら inactive）・エコーできる。
   */
  nbf?: number;
  /** OIDC アクセストークンの aud。RFC 7662 の aud に対応 */
  audience?: string[];
  /** 発行 OP の issuer URL。RFC 7662 の iss に対応 */
  issuer?: string;
  /** トークンの一意識別子。JWT の jti、Opaque は任意 */
  jti?: string;
  /**
   * トークンを発行した認証が満たした acr（OIDC Core 1.0 §2 / RFC 9068 §2.2.1）。
   * ID Token の `acr` と同じ値。Opaque トークンはクレームを持たないため、ここに保存した値を
   * イントロスペクションが返す（RFC 9470 §6.2）。
   */
  acr?: string;
  /**
   * Authorization Request の `claims` parameter（OIDC Core 1.0 §5.5）。
   * UserInfo route が `applyRequestedClaims()` へ渡せるよう、
   * 認可コード発行時に解決した claims をアクセストークン metadata として保存する。
   * UserInfo 検証ロジック自体はこのフィールドを参照せず、生成コードが伝播に使う。
   */
  claims?: ClaimsParameter;
  /**
   * このアクセストークンを認可コードを経ずに発行した Auth Transaction の ID（任意）。
   * Implicit Flow（OIDC Core 1.0 §3.2）は認可エンドポイントでトークンを発行するため、
   * ストアがトークンと認可リクエストを結び付けて記録するのに使う。認可コードから
   * 発行したトークンは、コードの transactionId でたどれるので設定しない。
   */
  transactionId?: string;
}

/**
 * アクセストークンを解決するインターフェース
 */
export interface AccessTokenResolver {
  /**
   * アクセストークンの情報を返す（なければ `null`）。
   *
   * 提示されたアクセストークンの保存済みの情報（サブジェクト、スコープ、有効期限など）を返す。
   */
  findAccessToken(token: string): Promise<AccessTokenInfo | null>;
}

/**
 * 個別 claim 要求の値型。
 * OIDC Core 1.0 §5.5.1: each claim entry is either `null` (default request),
 * or an object with optional `essential`, `value`, `values`.
 */
export interface ClaimRequestEntry {
  essential?: boolean;
  value?: unknown;
  values?: unknown[];
  [key: string]: unknown;
}

export type ClaimRequestValue = ClaimRequestEntry | null;

/**
 * claimsリクエストパラメータ
 * OIDC Core 1.0 Section 5.5
 *
 * `userinfo` と `id_token` の両方のトップレベルメンバーをサポートする。
 */
export interface ClaimsParameter {
  userinfo?: Record<string, ClaimRequestValue>;
  id_token?: Record<string, ClaimRequestValue>;
}
