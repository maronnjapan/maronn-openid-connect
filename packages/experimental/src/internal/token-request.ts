/**
 * core の `token-request.ts` から、experimental の関数の引数と戻り値の型を、同じ形で写した。
 *
 * experimental は core を import しないので、使う関数と型の写しを持つ（`packages/experimental/README.md`）。
 * core のこれらを直したときは、ここも同じように直すかを確かめる。
 */

/**
 * トークンエンドポイントへの生パラメータ（バリデーション前）
 *
 * application/x-www-form-urlencoded 形式のリクエストボディから取得した
 * 生の文字列マップを表す。grant_type は仕様上必須だが、
 * 「バリデーション前」のため型上は optional とし、
 * 欠損の検出は {@link validateGrantTypeSupported} で行う。
 */
export interface TokenRequestParams {
  grant_type: string;
  code?: string;
  redirect_uri?: string;
  // PKCE
  code_verifier?: string;
  // client_secret_post の場合に使用
  client_id?: string;
  client_secret?: string;
  // refresh_token grant
  refresh_token?: string;
  // refresh_token grant / client_credentials grant: 要求するスコープ（スペース区切り）
  scope?: string;
  // client_credentials grant: アクセストークンの audience（スペース区切り）
  audience?: string;
}

/**
 * トークンエンドポイントで使用するクライアント情報
 */
export interface TokenClientInfo {
  clientId: string;
  /**
   * クライアントシークレット。
   * RFC 6749 §2.1 / §3.2.1: public client（`tokenEndpointAuthMethods: ['none']`）は
   * シークレットを持たないため optional。confidential client では必須（未設定なら認証は必ず失敗する）。
   */
  clientSecret?: string;
  /**
   * client_secret を平文で持たないときに登録する、client_secret の SHA-256 ハッシュ
   * （base64url、パディング無し）。{@link hashClientSecret} で作る。
   * 設定すると {@link verifyClientSecret} は clientSecret を使わず、この値と照合する。
   *
   * SHA-256 は速いハッシュなので、短い値や推測できる値は総当たりで元に戻される。
   * client_secret は CSPRNG で作った十分長い値（例: 32 バイト）にすること。
   */
  clientSecretHash?: string;
  /**
   * このクライアントが使用してよい grant_type の一覧。
   * OIDC Dynamic Client Registration 1.0 §2 / RFC 7591 §2: 省略時の既定は
   * `["authorization_code"]`（refresh_token は不許可）。
   * 登録外の grant_type は RFC 6749 §5.2 の `unauthorized_client` で拒否される。
   */
  grantTypes?: string[];
  /**
   * このクライアントが要求してよい scope の一覧（RFC 7591 §2 の `scope`）。省略時は制限しない。
   * {@link ClientInfo.scope} と同じ値で、Device Authorization Grant や CIBA のように
   * Token Endpoint 側のクライアント情報で scope を受け付ける経路が照合に使う。
   */
  scope?: string[];
  /**
   * このクライアントが Token Endpoint などで使ってよいクライアント認証方式
   * （RFC 7591 §2 の `token_endpoint_auth_method` の値）。
   * 実際に使われた方式がこの一覧に無ければ `invalid_client` で拒否する（認証方式ダウングレードの防止）。
   *
   * - 省略すると RFC 7591 §2 の既定どおり `['client_secret_basic']`
   * - `['none']` は public client。`none` はほかの方式と並べられない
   * - `client_secret_basic` と `client_secret_post` のように、1 つのクライアントに複数の方式を
   *   許すときは並べる。シークレットはどの方式でも同じ `clientSecret`（`clientSecretHash`）と照合する
   * - 空の一覧はどの方式も許さない
   * - `private_key_jwt` のクライアントは、`private_key_jwt` の用途に登録した公開鍵（`ClientKeyResolver`）で
   *   クライアントアサーションの署名を検証する（OIDC Core 1.0 §9）。シークレットは使わない
   * - `tls_client_auth` と `self_signed_tls_client_auth` のクライアントは、TLS のクライアント証明書で認証する
   *   （RFC 8705 §2）。シークレットは使わない。証明書の照合は呼び出し側が行い、その結果を
   *   `extractClientCredentials()` の `mutualTls` で渡す。渡されなければ、このクライアントの認証は失敗する
   */
  tokenEndpointAuthMethods?: readonly ClientAuthMethod[];
  /**
   * `private_key_jwt` のクライアントアサーションを署名するアルゴリズム
   * （OIDC Dynamic Client Registration 1.0 §2 の `token_endpoint_auth_signing_alg`）。
   * 登録すると、ほかの alg で署名したアサーションを `invalid_client` で拒否する。
   * 省略すると、OP が受け付ける alg（`token_endpoint_auth_signing_alg_values_supported`）のどれでもよい。
   */
  tokenEndpointAuthSigningAlg?: string;
}

/**
 * クライアントに登録できるクライアント認証方式（RFC 7591 §2 の `token_endpoint_auth_method`）。
 * `none` はクライアント認証をしない public client を表す。
 * `private_key_jwt` は、クライアントの秘密鍵で署名した JWT で認証する方式である（OIDC Core 1.0 §9 / RFC 7523 §2.2）。
 * `tls_client_auth` と `self_signed_tls_client_auth` は、TLS のクライアント証明書で認証する方式である（{@link MutualTlsClientAuthMethod}、RFC 8705 §2）。
 */
export type ClientAuthMethod =
  | 'client_secret_basic'
  | 'client_secret_post'
  | 'private_key_jwt'
  | MutualTlsClientAuthMethod
  | 'none';

/**
 * TLS のクライアント証明書で認証するクライアント認証方式（RFC 8705 §2）。
 *
 * - `tls_client_auth`: 認証局が発行した証明書で認証する。証明書のサブジェクトを、クライアントが登録した値と照合する（RFC 8705 §2.1）
 * - `self_signed_tls_client_auth`: 自己署名の証明書で認証する。提示された証明書を、クライアントが登録した証明書と照合する（RFC 8705 §2.2）
 *
 * core は証明書を受け取らず、照合もしない。
 * TLS の終端から証明書を受け取る方法が環境ごとに違うので、照合は呼び出し側が行い、core はその結果（`MutualTlsClientAuthentication`）だけを受け取る。
 */
export type MutualTlsClientAuthMethod = 'tls_client_auth' | 'self_signed_tls_client_auth';

/**
 * リフレッシュトークンの情報
 * OAuth 2.1 Section 4.3
 *
 * iat / issuer は RFC 7662 (Token Introspection) のレスポンスに含めるため。
 * いずれも optional で、未設定の場合はイントロスペクションから省略される。
 *
 * authTime / nonce / acr / amr / azp は OIDC Core 1.0 Section 12.1 で
 * refresh_token grant で再発行される ID Token に「初回認証時と同じ値」を保持する
 * SHOULD/MUST が課されるため、初回発行時に保存し refresh 時に引き継ぐ。
 */
export interface RefreshTokenInfo {
  subject: string;
  clientId: string;
  scope: string[];
  expiresAt: number;
  used: boolean;
  /**
   * 認可付与の一意識別子。元の認可コードと同じ grantId を引き継ぐことで、
   * 認可コード再利用検知時にローテーション後の refresh token も失効できる。
   */
  grantId: string;
  /** 発行時刻（Unix epoch 秒）。RFC 7662 の iat に対応 */
  iat?: number;
  /**
   * 初回発行時刻（Unix epoch 秒）。
   * OAuth 2.1 §6.1: refresh token は initial issuance からの absolute lifetime のみで失効させる。
   * ローテーション時は元 RT の値をそのまま引き継ぎ、初回発行時（authorization_code grant）は
   * その時点の発行時刻を設定する。expiresAt は originalIssuedAt + absolute lifetime で決まる。
   */
  originalIssuedAt: number;
  /** 発行 OP の issuer URL。RFC 7662 の iss に対応 */
  issuer?: string;
  /**
   * この RT が直近にトークン化された時刻（Unix epoch 秒、任意）。
   * アイドル（非活動）タイムアウト判定に使う。ローテーション時に「今」へ更新する（スライディング）。
   * `originalIssuedAt`（絶対寿命の基準）とは別物で据え置き。未設定の場合や
   * `refreshTokenIdleTimeoutSeconds` 未指定時はアイドル判定をスキップする。
   */
  lastUsedAt?: number;
  /**
   * 認可時に決定されたアクセストークンの audience。
   * Refresh Token grant でもローテーション後のアクセストークンに同じ aud を保持する。
   * 拡大も欠損も許容しない。
   */
  audience?: string[];
  /**
   * 初回認証時刻（Unix epoch 秒）。
   * OIDC Core 1.0 Section 12.1: refresh で発行する ID Token の auth_time は初回認証時と同じ値。
   */
  authTime: number;
  /**
   * 初回認可リクエストの nonce。
   * 注: OIDC Core 1.0 §12.2 が列挙する refresh 再発行 ID Token の保持クレームに nonce は
   * 含まれない（§12.1 にも MUST 根拠は無い）。nonce は Authentication Request ↔ ID Token の
   * ワンタイム束縛（§2）であり、認可リクエストの無い refresh では保持してもリプレイ防止に
   * 寄与しない。生成 OP は既定で refresh 再発行 ID Token に nonce を出力しない。引き継ぎ
   * フィールド自体は将来用途のため残すが、ID Token への出力はしない。
   */
  nonce?: string;
  /**
   * 初回認証の Authentication Context Class Reference。
   * OIDC Core 1.0 Section 12.1 SHOULD: refresh の ID Token も同じ acr を保持。
   * refresh で発行するアクセストークンの acr（RFC 9068 §2.2.1）にも同じ値を使う。
   * 初回の発行で acr を決めなかった（要求も AcrResolver も無かった）場合は undefined。
   */
  acr?: string;
  /**
   * 初回認証の Authentication Methods References。
   * OIDC Core 1.0 Section 12.1 SHOULD: refresh の ID Token も同じ amr を保持。
   * 初回の発行で amr を決めなかった場合は undefined。
   */
  amr?: string[];
  /**
   * Authorized Party。multiple-audience の場合に必須 (OIDC Core 1.0 Section 2)。
   * 通常は client_id と同じ。refresh 時にも同じ値を保持する。
   */
  azp?: string;
  /**
   * この Refresh Token を束縛している OP 認証セッションの識別子。
   *
   * - **設定あり = online refresh token**: End-User がログインしている間だけ使える。
   *   {@link validateRefreshTokenSession} が毎回セッションの生存を確認し、
   *   終了していれば `invalid_grant` で拒否する。rotation では同じ値を引き継ぐ。
   * - **未設定 = offline refresh token**: OIDC Core 1.0 §11 の `offline_access` が
   *   付与された grant。End-User が居なくなった後も使える。
   */
  sessionId?: string;
}

/**
 * リフレッシュトークンを解決するインターフェース
 */
export interface RefreshTokenResolver {
  /**
   * リフレッシュトークンの情報を返す（なければ `null`）。
   *
   * 返す情報には、発行先のクライアント、スコープ、有効期限、使用済みかどうかなどが含まれる。
   * 使用済みのトークンも、少なくとも最初の発行から数える有効期間のあいだは返し続ける（{@link RefreshTokenResolver.revokeRefreshToken}）。
   */
  resolve(token: string): Promise<RefreshTokenInfo | null>;
  /**
   * リフレッシュトークンを使用済みにする。
   *
   * **実装は、レコードを削除せず、`used` を `true` に更新しなければならない**（できればアトミックに）。
   * `resolve` は、少なくともリフレッシュトークンの最初の発行から数える有効期間のあいだは、使用済みのレコードを返し続ける。
   * 有効期間を過ぎた後にレコードを消すのは構わない。
   *
   * レコードを削除せずに使用済みとして残すのは、ローテーション済みの古いリフレッシュトークンが再び提示されたことを検知するためである（OAuth 2.1 §4.3.1、RFC 9700 §4.14）。
   * 古いトークンが再び提示されたら、同じグラント ID のトークンをすべて失効させたい（`revokeTokensByGrantId`）。
   * この失効は、再び提示されたトークンを「存在するが使用済み」と判定できたときにしか行えない。
   * レコードを削除する実装では、再提示は「見つからない」として `invalid_grant` で拒否されるだけで `revokeTokensByGrantId` は呼ばれず、漏洩したトークンからローテーションで発行したトークンが有効なまま残る（SHOULD に反する）。
   */
  revokeRefreshToken(token: string): Promise<void>;
  /**
   * グラント ID が同じトークンをすべて失効させる。
   *
   * リフレッシュトークンの再利用を検知したときに、同じグラント ID のアクセストークンとリフレッシュトークンを失効させるために呼ぶ。
   * 認可サーバーは、そのリフレッシュトークンと、それをもとに発行したすべてのアクセストークンを失効させるべきである（SHOULD、OAuth 2.1 §4.3.1）。
   * このメソッドがなければ、再利用されたリフレッシュトークンは `invalid_grant` で拒否されるが、同じグラントで発行済みのほかのトークンは失効しない。
   */
  revokeTokensByGrantId?(grantId: string): Promise<void>;
}
