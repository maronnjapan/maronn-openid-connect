# @maronn-openid-connect/core

OpenID Connect Core 1.0 / OAuth 2.1 に準拠した OpenID Provider のコアロジックを持つパッケージ。
npm には出さない（`private: true`）。npm にある 0.14.1 が最後の版になる。[`@maronn-openid-connect/cli`](../cli) の `maronn-oidc generate` が、このパッケージのソースを、生成するコードの `core/`（Next.js は `_oidc-provider/core/`）に写す。利用者は core を生成したコードの一部として読み、変えられる。

「最新の OIDC/OAuth 仕様を素早く・忠実に・どこでも動く形で検証する」ための PoC 向けライブラリであり、Keycloak のような構築コストや IdaaS の契約なしに、自分の要件が仕様で実現できるかを検証するブリッジとして使う。検証後は本格的な IdaaS / OSS への移行を想定している。

## 特徴

- **外部依存ゼロ**: production の依存関係（dependencies）は空。内部実装のみで完結する
- **Web 標準 API のみ**: Web Crypto API / Fetch API 等の Web 標準のみを使用し、Node.js / エッジランタイム等 JavaScript が動く環境で動作する
- **純関数ベース**: HTTP の配線（ルーティング・リクエスト解析・レスポンス生成）は呼び出し側の責務。core はバリデーション・トークン生成などのロジックだけを提供する
- **ストレージ非依存**: クライアント情報・認可コード・トークン等の永続化は resolver / store インターフェースとして注入する。DB / KV / インメモリなど任意の実装を差し込める

## 生成したコードの中の core

core はインストールしない。`maronn-oidc generate` で Hono / Express / Fastify / Next.js 向けのコードを生成すると、生成したコードの `core/` に、`src/` のテスト以外のファイルが入る。
生成したコードは、core を `'../core/index.js'` のように相対パスで import する（Next.js の生成物は拡張子を付けない）。手で書いたコードからも、同じように import する。

```bash
pnpm dlx @maronn-openid-connect/cli generate hono
```

```typescript
import { createCachedSigningKeyProvider } from './oidc-provider/core/index.js';
```

以前の CLI で生成したコードは、npm の `@maronn-openid-connect/core` 0.14.1 を import したまま動き続ける。
新しい CLI で生成し直すと `core/` が生成される。手で書いたコードの core の import を `core/` へ向けてから、`package.json` から `@maronn-openid-connect/core` を外す。

core の修正は、新しい CLI の `generate --update` で取り込む。生成した後に変えていないファイルだけが上書きされ、変えたファイルは残る（[CLI の README](../cli/README.md#生成し直して修正を取り込む--update)）。

core を変えるときは、cli の changeset を書く。core の変更は、cli が生成するコードの変更になるためである（[RELEASE.md](../../RELEASE.md)「core は npm へ出さない」）。

## 準拠仕様

- OpenID Connect Core 1.0（Authorization Code Flow、Implicit Flow、Hybrid Flow）
- OpenID Connect Discovery 1.0
- OAuth 2.0 Multiple Response Type Encoding Practices（`response_type` の値の組み合わせ、`response_mode=fragment`）
- OAuth 2.1（PKCE S256 必須、refresh token は absolute lifetime で失効）
- RFC 7662 Token Introspection
- RFC 7009 Token Revocation
- RFC 9068 JWT Access Token（`jwt` 形式選択時）
- OIDC Core 1.0 §6.1 Request Object（by value・署名付き JWS）と §6.2 Request Object by reference（`request_uri`。RFC 9101 §5.2）
- OIDC Core 1.0 §9 / RFC 7523 クライアント認証（`client_secret_basic`、`client_secret_post`、`private_key_jwt`、public client の `none`）

## 提供機能（API 概要）

すべて `src/index.ts`（生成したコードの `core/index.ts`）から export される。

### 認可エンドポイント

| API | 役割 |
|---|---|
| 認可リクエスト検証のステップ関数 | 認可リクエストの検証（OIDC Core 1.0 §3.1.2 / OAuth 2.1）。`response_type=code`（呼び出し側が `validateResponseType` に渡せば Implicit Flow の `id_token token` と `id_token`、Hybrid Flow の `code id_token` / `code token` / `code id_token token` も）、PKCE（S256）、`scope` / `prompt` / `display` / `max_age` / `claims` / `acr_values` / `request` などのパラメータを、`resolveClientForAuthorization` / `resolveRequestObjectParams` / `resolveAuthorizationRedirectUri` / `rejectUnsupportedRequestParams` / `validateRequestObjectConsistency` / `validateResponseType` / `validateAuthorizationScope` / `validateClientScope` / `validateAuthorizationCodePkce` / `validatePromptParameter` / `applyOfflineAccessPolicy` / `validateDisplayParameter` / `resolveMaxAge` / `parseAudienceParameter` / `parseClaimsRequestParameter` / `validateAcrValuesParameter` が機能単位で検証する。`validateClientScope` は、クライアントに登録された `scope`（RFC 7591 §2）に無いスコープを `invalid_scope` で拒否する。`validateAuthorizationScope` は既定で `openid` を必須にし、`{ requireOpenIdScope: false }` を渡すと `openid` のないリクエストを OAuth 2.0 の認可リクエストとして受け付ける（OIDC Core 1.0 §3.1.2.2）。そのときも `code` 以外の `response_type` には `validateOpenIdScopeForResponseType` で `openid` を求める。`validateAcrValuesParameter` は、空白区切りの各値が RFC 6749 §3.3 の scope-token と同じ文字だけでできていることを確かめ、外れれば `invalid_request` で拒否する。`resolveRequestObjectParams` は、署名付き Request Object を、クライアントが `request_object` の用途に登録した公開鍵（JOSE ヘッダーを検査した後で鍵を読む `loadJwks` オプション）で検証し、`requestObjectSigningAlg` オプションに渡した登録 alg と違う Request Object を拒否する（OIDC Core 1.0 §6.3.2）。受け付ける alg の既定は core が検証できる `SUPPORTED_REQUEST_OBJECT_SIGNING_ALGS`（RS256 / RS384 / RS512 / ES256 / ES384 / ES512）。CLI 生成コードはこれらを個別に呼び出すため、検証ステップを消したり独自処理を足したりできる |
| Implicit Flow のステップ関数 | `response_type=id_token token` と `id_token`（OIDC Core 1.0 §3.2）の要求が、認可リクエスト検証に加えて満たすべき条件と、認可レスポンスの組み立て。`validateResponseType` の最後の引数に `IMPLICIT_RESPONSE_TYPES` を加えて渡すと、この 2 つも受け付ける。`requireNonce` は `nonce` を必須にし、`validateImplicitResponseMode` は `response_mode=query` を拒否し、`validateImplicitRedirectUri` は https 以外の redirect_uri を public client のループバックの http に限る（§3.2.2.1）。`returnsScopeClaimsInIdToken` は scope のクレームを ID Token に載せるか（`id_token` のとき。§5.4）を返し、`buildImplicitResponseParameters` がレスポンスのパラメータを、`buildFragmentResponseUrl` がそれをフラグメントに載せた URL を作る |
| Hybrid Flow のステップ関数 | `response_type=code id_token`、`code token`、`code id_token token`（OIDC Core 1.0 §3.3）の要求が、認可リクエスト検証に加えて満たすべき条件と、認可コードと一緒に返す認可レスポンスの組み立て。`validateResponseType` の最後の引数に `HYBRID_RESPONSE_TYPES` を加えて渡すと、この 3 つも受け付ける。`requireHybridNonce` は、認可エンドポイントが ID Token を返す `code id_token` と `code id_token token` で `nonce` を必須にする（§3.3.2.11。`code token` では任意のまま）。`validateHybridResponseMode` は `response_mode=query` を拒否し（OAuth 2.0 Multiple Response Type Encoding Practices §5）、`buildHybridResponseParameters` が認可コードとトークンを載せたレスポンスのパラメータを作る。ID Token の `c_hash` は `computeCHash` で求め、`buildIdTokenPayload` の `cHash` に渡す |
| `normalizeResponseType` / `responseTypeIncludes` / `isImplicitResponseType` / `isHybridResponseType` / `defaultResponseModeOf` | `response_type` の値の正規化（値の順序を問わない。OAuth 2.0 Multiple Response Type Encoding Practices §1.2）と判定、既定の response mode（トークンを返す response type はフラグメント。同 §2.1 / §3 / §5） |
| `validateRegisteredRedirectUris` | 登録 redirect_uri の妥当性検証（完全一致・fragment 拒否） |
| `request_uri` のステップ関数 | Request Object の参照渡し（OIDC Core 1.0 §6.2、RFC 9101 §5.2）。`validateRequestUri`（絶対 URL、https、公開ホスト、長さの上限。既定 512 文字。フラグメントは許す）/ `requestUriFetchUrl`（フラグメントを除いた取得先）/ `fetchRequestObjectByReference`（`GET`、`Accept: application/jwt`、リダイレクトに従わない、タイムアウトと本文の上限。失敗は `RequestUriError`）/ `matchesRegisteredRequestUri`（`require_request_uri_registration` の完全一致）/ `resolveRequestUriParams`（`request` との併用を `invalid_request` で、登録されていない `request_uri` と取得の失敗を理由を出さない `invalid_request_uri` で拒否し、取得した JWT を `request` に置き換えたパラメータを返す。検証は値渡しと同じ `resolveRequestObjectParams` が行う）。`rejectUnsupportedRequestParams` は、残っている（取得していない）`request_uri` を `request_uri_not_supported` で拒否する（取得する OP は先に `resolveRequestUriParams` で `request` に置き換える） |
| `parseRequestObject` | Request Object（署名付き JWS）のパースと署名検証（OIDC Core 1.0 §6.1）。使える alg がヘッダーの `alg` と同じ鍵だけで検証し（RFC 8725 §3.1。`resolveJwkSigningAlg` / `importJwkForJwsVerification`）、2048 ビット未満の RSA 鍵は使わない |
| `createAuthorizationCode` | 認可コードデータの生成（保存は呼び出し側の責務。OAuth 2.1 §4.1.2） |
| `AuthorizationError` / `AuthorizationErrorCode` | 認可エンドポイントのエラー表現 |

### 認証トランザクション（ログイン・同意画面）

| API | 役割 |
|---|---|
| `createAuthTransaction` / `getAuthTransaction` | 認可リクエスト受信〜認可コード発行までのコンテキストを KV ストアに保存・復元する（Auth Transaction ID 方式） |
| `validateCsrfToken` | ログイン / 同意フォームの CSRF トークン検証 |
| `handleLoginFailure` / `completeAuthTransaction` | ログイン失敗処理・トランザクション完了（認可レスポンス生成） |
| `prompt=none` のステップ関数 | `prompt=none` の検証（`login_required` / `consent_required`。OIDC Core 1.0 §3.1.2.1）。`resolvePromptNoneSession`（アクティブセッションの解決） / `validatePromptNoneIdTokenHint`（`id_token_hint` の subject 一致） / `validatePromptNoneConsent`（同意済みスコープの確認）。CLI 生成コードはこれらをこの順に呼び出す |
| `requiresReauthentication` | `prompt=login` / `max_age` による再認証要否の判定（OIDC Core 1.0 §3.1.2.3） |

`prompt` は `none` / `login` / `consent` / `select_account` を受理し、`none` と他値の併用は仕様通り拒否する。

### トークンエンドポイント

| API | 役割 |
|---|---|
| クライアント認証のステップ関数 | クライアント認証（`client_secret_basic` / `client_secret_post` / `private_key_jwt` / public client の `none`。OAuth 2.1 §2.3、OIDC Core 1.0 §9）。`extractClientCredentials`（提示された資格情報と使用方式の抽出。`client_assertion_type` と `client_assertion` があれば `private_key_jwt` で、シークレットとの併用は `invalid_request`。`client_id` がなければアサーションの `sub` をクライアント ID にする。mTLS のクライアント認証（RFC 8705 §2）は、証明書の照合を呼び出す側が済ませて `ClientAuthContext.mutualTls`（`{ clientId, method }`）で渡すと、ほかの認証情報を提示していない同じ `client_id` のリクエストの方式を `tls_client_auth` か `self_signed_tls_client_auth` にする） / `resolveAuthenticatedTokenClient`（登録クライアントの解決） / `validateClientAuthMethod`（使われた方式が `TokenClientInfo.tokenEndpointAuthMethods` のどれかであることの検証。省略すると `['client_secret_basic']`、`['none']` は public client で、`client_secret_basic` と `client_secret_post` のように複数の方式を並べられる。public client かどうかは `isPublicTokenClient` で判定する） / `verifyClientSecret`（定数時間比較。`clientSecretHash` を登録したクライアントは、提示値の SHA-256 ハッシュと比べる。どの方式で提示されても同じシークレットと比べる）。CLI 生成コードはこれらを個別に呼び出し、使われた方式が `private_key_jwt` なら下の行の関数でアサーションを検証する |
| `private_key_jwt` のステップ関数 | クライアントアサーション（OIDC Core 1.0 §9 / RFC 7523 §3）の検証を責務ごとに分けたもの。`decodeClientAssertion`（JWS のコンパクト形式の分解とヘッダーの検査）/ `validateClientAssertionAlg`（OP が受け付ける alg だけを通し、`none` と HS 系は常に拒否し、クライアントが `token_endpoint_auth_signing_alg`（`TokenClientInfo.tokenEndpointAuthSigningAlg`）を登録していればその alg だけを通す）/ `validateClientAssertionClaims`（`iss` と `sub` が `client_id`、`aud` に呼ばれたエンドポイントの URL か issuer、`exp` は必須、`iat` と `nbf` は時計のずれを許して確かめ、`jti` は必須。個別の `validateClientAssertionSubject` / `validateClientAssertionAudience` / `validateClientAssertionTimes` / `requireClientAssertionJti` も使える）/ `loadClientAssertionKeys`（`ClientKeyResolver` から `private_key_jwt` の用途の鍵を `kid` を手がかりに読む。`jwks_uri` の取得の失敗は理由を出さない `invalid_client`）/ `verifyClientAssertionSignature` / `consumeClientAssertionJti`（`ClientAssertionJtiStore` に `client_id` と `jti` の組を期限まで覚えさせ、再利用を拒否する）。失敗はどれも `invalid_client` |
| トークンリクエスト検証のステップ関数 | `validateGrantTypeSupported`（OP 全体での grant_type サポート判定） / `resolveAuthenticatedTokenClient`（認証済みクライアントの解決） / `validateClientGrantType`（クライアント単位の grant_type 認可）。CLI 生成コードはこれらを個別に呼び出す |
| authorization_code のステップ関数 | `resolveAuthorizationCode` / `validateAuthorizationCodeUnused` / `validateAuthorizationCodeClient` / `validateAuthorizationCodeExpiration` / `validateAuthorizationCodeRedirectUri` / `verifyAuthorizationCodePkce` / `consumeAuthorizationCode` / `buildValidatedAuthorizationCodeRequest` |
| refresh_token のステップ関数 | `resolveRefreshToken` / `validateRefreshTokenUnused` / `validateRefreshTokenClient` / `validateRefreshTokenExpiration` / `validateRefreshTokenIdleTimeout` / `validateRefreshTokenSession` / `validateRefreshTokenScope` / `buildValidatedRefreshTokenRequest` |
| client_credentials のステップ関数 | `validateClientCredentialsGrantAllowed` / `validateClientCredentialsConfidentialClient` / `resolveClientCredentialsScope` / `resolveClientCredentialsAudience` / `buildValidatedClientCredentialsRequest` / `buildClientCredentialsTokenResponse`（RFC 6749 §4.4 / OAuth 2.1 §4.2）。コンフィデンシャルクライアントだけに、クライアントが登録したスコープの範囲で、`sub` が `client_id` のアクセストークンを発行するための検証と組み立て。`openid` と `offline_access` は拒否し、`audience` は許可リストと照合する（外れれば `invalid_target`、RFC 8707 §2） |
| トークンレスポンス生成のステップ関数 | アクセストークンと ID トークンの発行。`buildAccessTokenPayload`（RFC 9068 の payload 構築） / `computeAtHash`（OIDC Core 1.0 §3.1.3.6） / `computeCHash`（Hybrid Flow で認可コードと一緒に返す ID Token の `c_hash`。OIDC Core 1.0 §3.3.2.11） / `resolveAcrAmr`（`acr` / `amr` の解決） / `selectPreferredAcr`（要求された acr 値のうち最も優先する値） / `buildIdTokenPayload`（ID Token クレームの構築） / `applyRequestedIdTokenClaims`（`claims` パラメータの `id_token` で個別に要求されたクレームの追加。OIDC Core 1.0 §5.5） / `generateIdToken`（署名）。CLI 生成コードはこれらを個別に呼び出すため、ID Token へ独自クレームを足したり、発行処理を差し替えたりしやすい |
| `buildAccessTokenAudience` / `buildIdTokenAudience` | audience の構築 |
| `TokenError` / `TokenErrorCode` | トークンエンドポイントのエラー表現（OAuth 2.1 §3.2.3） |

- ID トークンは RS256 で署名され、`iss` / `sub` / `aud` / `exp` / `iat` に加え、条件に応じて `auth_time` / `nonce` / `at_hash` / `acr` / `amr` を含む。`acr` / `amr` は `AcrResolver` を注入して決定する。`AcrResolver` を使わずに要求された値を `acr` にするなら、`selectPreferredAcr` で最も優先する値を選ぶ
- アクセストークンにも、ID トークンと同じ `acr` を `buildAccessTokenPayload` の `acr` で載せられる（RFC 9068 §2.2.1）。`AccessTokenInfo.acr` に保存すると、`buildIntrospectionResponse` がイントロスペクションのレスポンスに `acr` を含める（RFC 9470 §6.2）
- アクセストークンは `createJwtAccessTokenIssuer`（RFC 9068 準拠 JWT）と `createOpaqueAccessTokenIssuer`（不透明文字列。ストア検証前提で Introspection / Revocation と相性が良い）を切り替えられる
- リフレッシュトークンは rotation 前提で、absolute lifetime（初回発行時刻起点）でのみ失効する（OAuth 2.1 §6.1）

### UserInfo エンドポイント

| API | 役割 |
|---|---|
| UserInfo のステップ関数 | アクセストークン検証とクレーム応答（OIDC Core 1.0 §5.3）。`resolveUserInfoAccessToken` / `validateUserInfoTokenExpiration` / `validateUserInfoScope` / `validateUserInfoAudience` / `resolveUserInfoClaims` / `filterClaimsByScope` / `applyRequestedClaims`。CLI 生成コードはこれらを個別に呼び出す |
| `filterClaimsByScope` / `SCOPE_CLAIMS_MAP` | scope（`profile` / `email` / `address` / `phone`）に応じた標準クレームのフィルタリング（OIDC Core 1.0 §5.4） |
| `generateUserInfoJwt` | 署名付き UserInfo レスポンス（JWT）の生成 |
| `UserInfoError` / `UserInfoErrorCode` | `invalid_token` / `insufficient_scope` エラー表現 |

`claims` リクエストパラメータ（OIDC Core 1.0 §5.5）による個別クレーム要求にも対応する。

### Discovery / JWKS

| API | 役割 |
|---|---|
| `buildProviderMetadata` | OpenID Provider Metadata の生成（OpenID Connect Discovery 1.0）。`tokenEndpointAuthMethodsSupported` に `private_key_jwt` か `client_secret_jwt` があれば、`tokenEndpointAuthSigningAlgValuesSupported` は必須で空にできない（RFC 8414 §2。無いか空なら例外） |
| `exportPublicJwk` / `exportJwks` / `signingKeysToJwkSet` | 公開鍵の JWK / JWK Set 化（秘密鍵パラメータは型レベルで排除） |

### 署名鍵管理

| API | 役割 |
|---|---|
| `createCachedSigningKeyProvider` | 署名鍵プロバイダーのキャッシュラッパー（TTL 付きで鍵ローテーションに追随）。返す `CachedSigningKeyProvider` の `invalidate()` はキャッシュを捨てるので、ローテーションした直後に呼べば次のリクエストから新しい鍵で署名し、JWKS に公開する（OIDC Core 1.0 §10.1.1） |
| `selectSigningKeyByAlg` | 登録済み鍵セットからのアルゴリズム別の鍵選択 |
| `assertHasRs256Key` / `assertKeyStrength` / `assertKidStrategyConsistent` | RS256 鍵の存在・鍵強度・kid 戦略の整合性チェック |

鍵は `SigningKeyProvider` インターフェース（`getSigningKeys(): Promise<SigningKey[]>`）として注入する。配列の先頭の鍵が新しいトークンの署名に使われ、2 本目以降はローテーション済み鍵や別アルゴリズムの鍵として JWKS で公開される。ローテーションでは新しい鍵を先頭に置き、古い鍵はそれで署名したトークンが失効するまで後ろに残す。

### Introspection / Revocation

| API | 役割 |
|---|---|
| Introspection のステップ関数 | RFC 7662 準拠のトークン照会（クライアント認証必須、`active: false` 応答は最小限）。`requireIntrospectionToken` / `requireIntrospectionClient` / `requireConfidentialIntrospectionCaller` / `resolveIntrospectionToken` / `isIntrospectionTokenActive` / `buildIntrospectionResponse` / `INACTIVE_INTROSPECTION_RESPONSE` |
| Revocation のステップ関数 | RFC 7009 準拠のトークン失効（他クライアントのトークン指定は `invalid_grant`、refresh 失効時は同一 grant のアクセストークンも cascade 失効）。`requireRevocationToken` / `requireRevocationClient` / `resolveRevocationTarget` / `validateRevocationTokenClient` / `revokeResolvedToken` / `revokeGrantAccessTokens` |

### クライアントの公開鍵

| API | 役割 |
|---|---|
| `ClientKeyResolver` | クライアントが用途ごとに登録した公開鍵を返す口（`findClientKeys(clientId, purpose, hint?)`）。用途の `ClientKeyPurpose` は鍵を使う処理の名前で、`private_key_jwt`（クライアント認証。OIDC Core 1.0 §9）、`request_object`（署名付き Request Object。OIDC Core 1.0 §6.3.2）、`dpop`（DPoP proof。RFC 9449）などの文字列で、ほかの用途も足せる。鍵を使う処理は、保存先を知らずに自分の用途の鍵だけを受け取る。鍵の追加や削除がすぐ効くように、実装は呼ばれるたびに保存先を読む。`hint` は検証する JWS の `kid` で、`jwks_uri` から鍵を取り直す合図になる（OIDC Core 1.0 §10.1.1）。core で鍵を受け取るのは `resolveRequestObjectParams`（`request_object`）と `loadClientAssertionKeys`（`private_key_jwt`）で、DPoP の検証は持たない |
| `createClientKeyResolver` | クライアントごとの「用途 → JWK Set」（`ClientKeysByPurpose`）を返す関数から `ClientKeyResolver` を作る。設定ファイルや環境変数に書いたクライアントの鍵のように、鍵をまとめて持つ保存先に使う |
| `withClientJwksUriKeys` / `createClientJwksUriCache` / `fetchClientJwkSet` | クライアントの `jwks_uri`（RFC 7591 §2）から鍵を返す。`withClientJwksUriKeys` が `jwks_uri` を登録したクライアントの鍵を `jwks_uri` から返すように `ClientKeyResolver` を包み、`createClientJwksUriCache` が期限（`Cache-Control: max-age` を下限 30 秒・上限 300 秒に丸める）と見慣れない kid での取り直しを持つキャッシュ、`fetchClientJwkSet` がリダイレクトに従わずタイムアウトと本文の上限を持つ 1 回の取得を受け持つ |
| `validateClientJwksUri` / `parseClientJwkSet` / `resolveClientJwksTtlSeconds` | `jwks_uri` の宛先の検査（https、`localhost` とループバック・私設・リンクローカルの IP リテラルの拒否）、取得した文書の検査（秘密鍵と対称鍵を含む JWK Set の拒否、署名用の公開鍵への正規化）、応答の `Cache-Control` からの期限の算出。既定値は `DEFAULT_CLIENT_JWKS_URI_OPTIONS` で、どれも引数で上書きできる |

### ユーティリティ

| API | 役割 |
|---|---|
| `generateRandomString` | CSPRNG ベースのランダム文字列生成 |
| `validateIdTokenHint` | `id_token_hint` の署名・クレーム検証（OIDC Core 1.0 §3.1.2.2） |
| `sanitizeErrorDescription` | `error_description` の RFC 6749 §5.2 準拠サニタイズ |
| `extractAlgorithmParamsFromJwk` / `getJwaAlgorithm` | JWK ⇔ Web Crypto アルゴリズムパラメータの変換 |

## 設計方針

core は「検証・生成ロジック」と「HTTP / ストレージ」を分離している。

```
HTTP リクエスト解析      ← 利用者（または CLI 生成コード）
  ↓ パラメータ（Record<string, string>）
core の純関数            ← このパッケージ（生成したコードの core/）
  ↓ resolver / store 呼び出し
永続化・クライアント管理  ← 利用者が注入（DB / KV / インメモリ）
```

### 関数を組み合わせる

検証には、その処理に必要な値だけを渡せる。
たとえば有効期限の検証には `{ expiresAt: 1700000060 }`、クライアントの照合には `{ clientId: 'client-1' }` を渡す。
ストアを受け取る関数も、読み取りなら `get`、削除なら `delete` のように使用するメソッドだけを要求する。

```typescript
import {
  requireAuthorizationCode,
  validateAuthorizationCodeExpiration,
  validateAuthorizationCodeClient,
  requireCodeVerifier,
  validateCodeVerifier,
  verifyPkceCodeVerifier,
} from './oidc-provider/core/index.js';

const code = requireAuthorizationCode('authorization-code');
validateAuthorizationCodeExpiration({ expiresAt: 1700000060 }, 1700000000);
validateAuthorizationCodeClient({ clientId: 'client-1' }, 'client-1');
const verifier = requireCodeVerifier('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk');
validateCodeVerifier(verifier);
await verifyPkceCodeVerifier(
  verifier,
  'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
  'S256',
);
```

この例は各関数の入力例であり、トークン発行フロー全体ではない。
実際のフローでは、ストアから取得した認可コードに対して再利用、期限、クライアント、リダイレクト先、PKCE を検証し、コードを消費してからトークンを発行する。
再利用時のトークン失効を含む `validateAuthorizationCodeUnused` と、使用済みかどうかを判定するだけの `validateAuthorizationCodeNotUsed` は、ストレージ処理をどこで組み立てるかに応じて選べる。

| 処理 | 個別に呼び出せる関数 |
|---|---|
| 認可パラメータの検証 | `validateSupportedResponseType`、`validateClientResponseType`、`requireAuthorizationScope`、`requireExplicitAuthorizationScope`、`validateAuthorizationScopeNotEmpty`、`parseScope`、`findUnregisteredClientScopes`、`validateOpenIdScope`、`parsePromptValues`、`validatePromptValues`、`validatePromptNoneNotCombined`、`validateMaxAge`、`validateDefaultMaxAge`、`parseAcrValues`、`validateAcrValues`、`requireCodeChallenge`、`requireCodeChallengeMethod`、`validateCodeChallengeMethod`、`validateS256CodeChallenge`、`resolveRedirectUri` |
| Request Object の反映 | `mergeRequestObjectParams`。署名検証済みのクレームを渡す |
| 同意結果の適用 | `filterOfflineAccessScope`。判定済みの真偽値を渡す |
| 認可コードの検証 | `requireAuthorizationCode`、`requireStoredAuthorizationCode`、`validateAuthorizationCodeNotUsed`、`requireTokenRequestRedirectUri`、`validateAuthorizationCodeRedirectUriMatch`、`hasPkceBinding`、`requirePkceBinding`、`requireCodeVerifier`、`validateCodeVerifier`、`verifyCodeChallenge`、`verifyPkceCodeVerifier` |
| リフレッシュトークンの検証 | `requireRefreshToken`、`requireStoredRefreshToken`、`validateRefreshTokenNotUsed`、`requireRefreshTokenSession`、`validateRefreshTokenSessionSubject`、`parseScope`、`validateRefreshTokenScopeNotEmpty`、`validateRefreshTokenScopeWithinGrant`。ストアから読み取った値を渡す |
| client_credentials グラントの検証 | `validateClientCredentialsScopeAllowed`、`validateClientCredentialsScopeRegistered`。解析済みのスコープと、クライアントが登録したスコープを渡す |
| クライアント資格情報の処理 | `parseBasicClientCredentials`、`validateSingleClientAuthMethod`、`validateClientIdConsistency`、`requireClientId`、`selectPresentedClientAuthMethod`、`selectRegisteredClientAuthMethods`、`isPublicTokenClient`、`validateClientAuthMethodAllowed`、`requireClientSecret`、`verifyClientSecretValue`、`verifyClientSecretHash`、`extractClientAssertion`、`validateClientAssertionNotCombined`、`resolveClientAssertionClientId`。登録用のハッシュは `hashClientSecret` で作る |
| 認証トランザクション | `buildAuthTransaction`、`validateAuthTransactionExpiration`、`evaluateLoginFailure`、`computeAuthTransactionTtlSeconds`、`buildAuthorizationResponseParams`。保存や削除は行わない |
| prompt=none の判定 | `requirePromptNoneSession`、`validatePromptNoneConsentGranted`。解決済みのセッションと同意の照会結果を渡す |
| 認可コードの発行 | `buildAuthorizationCodeData`。生成済みの認可コード、grantId、現在時刻を渡す |
| acr の要求値 | `selectRequestedAcrValues`、`selectPreferredAcr` |
| Introspection の活性判定 | `isAccessTokenActive`、`isRefreshTokenActive`。有効期限、使用済みフラグ、現在時刻を渡す |
| クレームの値の照合 | `matchesRequestedClaimValue` |
| JWT の組み立て | `buildJoseHeader`、`encodeJwtSigningInput`、`signJwt`。クレームの検証と署名鍵に合うアルゴリズムの選択は呼び出し側が行う |
| ID Token のペイロード検証 | `validateIdTokenIssuer`、`validateIdTokenExpiration`、`validateIdTokenAuthorizedParty` |
| ID Token hint の検証 | `decodeIdTokenHint`、`validateIdTokenHintHeader`、`selectIdTokenHintKeys`、`verifyIdTokenHintSignature`、`validateIdTokenHintIssuer`、`validateIdTokenHintAudience`、`validateIdTokenHintExpiration`、`validateIdTokenHintIssuedAt`、`requireIdTokenHintSubject` |

ID Token hint の各関数を組み合わせる場合は、上表の順に検証し、すべて通過してからクレームを使用する。
`decodeIdTokenHint` の結果は未検証であり、デコードだけでは署名や発行者を確認していない。
`validateIdTokenHint` はこれらの検証をまとめて実行する。

時刻を受け取る関数には固定値やアプリケーションの時計を渡せる。
トークン、認可コード、再認証の時刻は Unix epoch 秒、認証トランザクションの関数（`buildAuthTransaction`、`validateAuthTransactionExpiration`、`computeAuthTransactionTtlSeconds`）はミリ秒で指定する。

注入インターフェースの例: `ClientResolver`（クライアント情報）、`ClientKeyResolver`（クライアントの公開鍵）、`ClientAssertionJtiStore`（使用済みのクライアントアサーションの `jti`）、`AuthorizationCodeResolver` / `RefreshTokenResolver` / `AccessTokenResolver`（トークン引き当て）、`SessionResolver` / `ConsentResolver`（セッション・同意状態）、`AuthTransactionStore`（認証トランザクション）、`SigningKeyProvider`（署名鍵）。

実際の配線例は [`@maronn-openid-connect/cli`](../cli) が生成するコード、および本リポジトリの `samples/*` を参照。

## ライセンス

MIT
