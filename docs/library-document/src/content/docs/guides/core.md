---
title: Using core
description: How to read and change the core code that maronn-oidc generate writes.
---

core は、OP のコアロジックを純関数として持つコードです。
npm では配りません。`maronn-oidc generate` が、生成するコードの `core/`（Next.js は `_oidc-provider/core/`）に core のソースを写します。
生成したコードのステップは core の関数を呼ぶので、core を読むと、ステップが何を確かめているかが分かります。core のファイルを変えると、OP の振る舞いを変えられます。

## 生成物の core/

- 置き場所：Hono、Express、Fastify は `oidc-provider/core/`、Next.js は `--output` の下の `_oidc-provider/core/`
- 中身：リポジトリの `apps/hono/src/oidc-provider/core` の、テスト以外のファイル。`core/index.ts` が、このページの API をすべて export する
- import：生成したコードは、`'../core/index.js'` のように相対パスで core を import する。Next.js の生成物は、ほかのファイルと同じく拡張子を付けずに `'../core'` のように import する

手で書いたコードからも、同じように相対パスで import します。

```typescript
import { createCachedSigningKeyProvider, type SigningKey } from './oidc-provider/core/index.js';
```

### core を変えるとき

- core の修正は、新しい CLI に `--update` を付けて生成し直して取り込みます。変えていないファイルだけが上書きされ、変えた `core/` のファイルは残って一覧に出ます（[Updating Generated Code](../cli/#updating-generated-code)）。残ったファイルに修正を取り込むときに見比べられるよう、生成直後にコミットしてから変えてください
- `@maronn-openid-connect/experimental` と `@maronn-openid-connect/google-login` は core に依存せず、core から使う関数の写しを自分の中に持ちます。生成物の `core/` を変えても、その写しは変わりません。たとえば、`core/` のリフレッシュトークンの検証を変えても、ID-JAG（`--enable id-jag`）がリフレッシュトークンを `subject_token` として受け取るときの検証は元のままです
- `maronn-oidc explain fn <name>` は、core の関数を `core client-auth.ts:368` のように示します。生成物の `core/client-auth.ts` の同じ行です
- `npm audit` と Dependabot は、生成物の中の core を検出しません。core の修正は、CLI の変更履歴（Changeset）で知らせます

### 以前の CLI で生成したコード

以前の CLI で生成したコードは、npm の `@maronn-openid-connect/core` を import します。npm にある 0.14.1 のままで動き続けますが、core の新しい版は npm に出ません。
新しい CLI で生成し直すと `core/` が生成され、生成したコードは `core/` を import するようになります。そのあと、手で書いたコードの core の import を `core/` へ向け、`package.json` から `@maronn-openid-connect/core` を外してください。
npm の core と生成物の `core/` が両方読み込まれると、片方の `TokenError` などのエラーを、もう片方の `instanceof` が認めません。

## Design

core は「検証・生成ロジック」と「HTTP / ストレージ」を分離しています。

```
HTTP リクエスト解析      ← 利用者（または CLI 生成コード）
  ↓ パラメータ（Record<string, string>）
core の純関数            ← 生成物の core/
  ↓ resolver / store 呼び出し
永続化・クライアント管理  ← 利用者が注入（DB / KV / インメモリ）
```

- **HTTP 配線は利用者の責務**: core はルーティングもリクエストの解析もせず、パース済みパラメータを受け取って検証結果やレスポンスデータを返します
- **ストレージは resolver / store として注入**: `ClientResolver`（クライアント情報）、`ClientKeyResolver`（クライアントの公開鍵）、`ClientAssertionJtiStore`（使用済みのクライアントアサーションの `jti`）、`AuthorizationCodeResolver` / `RefreshTokenResolver` / `AccessTokenResolver`（トークン引き当て）、`SessionResolver` / `ConsentResolver`（セッション・同意状態）、`AuthTransactionStore`（認証トランザクション）、`SigningKeyProvider`（署名鍵）
- **Web 標準 API のみ**: Web Crypto API 等のみを使用し、外部依存はゼロ

## API Overview

### Authorization Endpoint

| API | 役割 |
|---|---|
| 認可リクエスト検証のステップ関数 | 認可リクエストの検証（OIDC Core 1.0 §3.1.2 / OAuth 2.1）。`resolveClientForAuthorization` / `resolveRequestObjectParams` / `resolveAuthorizationRedirectUri` / `rejectUnsupportedRequestParams` / `validateRequestObjectConsistency` / `validateResponseType` / `validateAuthorizationScope` / `validateClientScope` / `validateAuthorizationCodePkce` / `validatePromptParameter` / `applyOfflineAccessPolicy` / `validateDisplayParameter` / `resolveMaxAge` / `parseAudienceParameter` / `parseClaimsRequestParameter` / `validateAcrValuesParameter`。`validateClientScope` は、クライアントに登録された `scope`（RFC 7591 §2）に無いスコープを `invalid_scope` で拒否する。`validateAuthorizationScope` は既定で `openid` を必須にし、`{ requireOpenIdScope: false }` を渡すと `openid` のないリクエストを OAuth 2.0 の認可リクエストとして受け付ける（OIDC Core 1.0 §3.1.2.2）。そのときも `code` 以外の `response_type` には `validateOpenIdScopeForResponseType` で `openid` を求める。`validateAcrValuesParameter` は、`acr_values` の空白区切りの各値が RFC 6749 §3.3 の scope-token と同じ文字だけでできていることを確かめ、外れれば `invalid_request` で拒否する。`resolveRequestObjectParams` は、署名付き Request Object を、クライアントが `request_object` の用途に登録した公開鍵で検証する。鍵は `loadJwks` オプションで渡し、JOSE ヘッダーの検査を通った後でだけ、ヘッダーの `alg` と `kid` を引数に呼ぶ（値で持つ鍵は `async () => jwks` で渡す）。`requestObjectSigningAlg` オプションにクライアントが登録した `request_object_signing_alg` を渡すと、ヘッダーの `alg` が違う Request Object を `alg: "none"` も含めて拒否する（OIDC Core 1.0 §6.3.2）。受け付ける alg（`supportedSigningAlgs`）の既定は、core が検証できる `SUPPORTED_REQUEST_OBJECT_SIGNING_ALGS`（RS256、RS384、RS512、ES256、ES384、ES512） |
| Implicit Flow のステップ関数 | `response_type=id_token token` と `id_token`（OIDC Core 1.0 §3.2）の要求が、認可リクエスト検証に加えて満たすべき条件と、認可レスポンスの組み立て。`validateResponseType` の最後の引数に `IMPLICIT_RESPONSE_TYPES` を加えて渡すと、この 2 つも受け付ける。`requireNonce` は `nonce` を必須にし、`validateImplicitResponseMode` は `response_mode=query` を拒否し、`validateImplicitRedirectUri` は https 以外の redirect_uri を public client のループバックの http に限る（§3.2.2.1）。`returnsScopeClaimsInIdToken` は scope のクレームを ID Token に載せるか（`id_token` のとき。§5.4）を返し、`buildImplicitResponseParameters` がレスポンスのパラメータを、`buildFragmentResponseUrl` がそれをフラグメントに載せた URL を作る |
| Hybrid Flow のステップ関数 | `response_type=code id_token`、`code token`、`code id_token token`（OIDC Core 1.0 §3.3）の要求が、認可リクエスト検証に加えて満たすべき条件と、認可コードと一緒に返す認可レスポンスの組み立て。`validateResponseType` の最後の引数に `HYBRID_RESPONSE_TYPES` を加えて渡すと、この 3 つも受け付ける。`requireHybridNonce` は、認可エンドポイントが ID Token を返す `code id_token` と `code id_token token` で `nonce` を必須にする（§3.3.2.11。`code token` では任意のまま）。`validateHybridResponseMode` は `response_mode=query` を拒否し（OAuth 2.0 Multiple Response Type Encoding Practices §5）、`buildHybridResponseParameters` が認可コードとトークンを載せたレスポンスのパラメータを作る。ID Token の `c_hash` は `computeCHash` で求め、`buildIdTokenPayload` の `cHash` に渡す |
| `normalizeResponseType` / `responseTypeIncludes` / `isImplicitResponseType` / `isHybridResponseType` / `defaultResponseModeOf` | `response_type` の値の正規化（値の順序を問わない。OAuth 2.0 Multiple Response Type Encoding Practices §1.2）と判定、既定の response mode（トークンを返す response type はフラグメント。同 §2.1 / §3 / §5） |
| `validateRegisteredRedirectUris` | 登録 redirect_uri の妥当性検証（完全一致・fragment 拒否） |
| `parseRequestObject` | Request Object（署名付き JWS）のパースと署名検証（OIDC Core 1.0 §6.1）。登録した alg との不一致（`requiredSigningAlg`）、`alg: "none"`、受け付けない alg を、鍵を読む前に拒否する。署名の検証には、使える alg がヘッダーの `alg` と同じ鍵だけを使い（RFC 8725 §3.1）、`use` が `sig` 以外の鍵と 2048 ビット未満の RSA 鍵（RFC 7518 §3.3）は使わない |
| `resolveJwkSigningAlg` / `importJwkForJwsVerification` | JWK が使える唯一の alg（RSA 鍵は `alg`、無ければ RS256。EC 鍵は `crv` から ES256 / ES384 / ES512）の決定と、その alg のとおりの検証用 import（RFC 8725 §3.1） |
| `createAuthorizationCode` | 認可コードデータの生成（保存は呼び出し側の責務） |
| `request_uri` の関数 | Request Object by reference（OIDC Core 1.0 §6.2、RFC 9101 §5.2）。`validateRequestUri`（512 文字まで、https の公開ホスト。`allowInsecure` で開発用に緩める）/ `requestUriFetchUrl`（フラグメントを除く）/ `matchesRegisteredRequestUri`（登録した `request_uris` との完全一致）/ `fetchRequestObjectByReference`（`Accept: application/jwt` の GET、リダイレクトに従わず、タイムアウトと本文の上限を持つ。`fetch` を注入できる）/ `resolveRequestUriParams`（`request` との併用を `invalid_request`、未登録と取得の失敗を `invalid_request_uri` で拒否し、取得した JWT を `request` に置き換えたパラメータを返す）。取得の失敗は `RequestUriError`（`isRequestUriError`）。`rejectUnsupportedRequestParams` は、残っている（取得していない）`request_uri` を `request_uri_not_supported` で拒否する（取得する OP は先に `resolveRequestUriParams` で `request` に置き換える） |

### Auth Transaction (Login / Consent)

認可リクエスト受信から認可コード発行までのコンテキストは、Auth Transaction ID 方式（サーバーサイド KV ストアへの一時保存）で管理します。

| API | 役割 |
|---|---|
| `createAuthTransaction` / `getAuthTransaction` | トランザクションの作成・復元 |
| `validateCsrfToken` | ログイン / 同意フォームの CSRF トークン検証 |
| `handleLoginFailure` / `completeAuthTransaction` | ログイン失敗処理・認可レスポンス生成 |
| `prompt=none` のステップ関数 | `prompt=none` の検証（`login_required` / `consent_required`）。`resolvePromptNoneSession` / `validatePromptNoneIdTokenHint` / `validatePromptNoneConsent` |
| `requiresReauthentication` | `prompt=login` / `max_age` による再認証要否の判定 |

### Token Endpoint

| API | 役割 |
|---|---|
| クライアント認証のステップ関数 | クライアント認証（`client_secret_basic` / `client_secret_post` / `private_key_jwt` / public client の `none`）。`extractClientCredentials` / `resolveAuthenticatedTokenClient` / `validateClientAuthMethod` / `verifyClientSecret`。`extractClientCredentials` は `client_assertion` と `client_assertion_type` を先に見て、片方だけなら `invalid_request`、未知の type なら `invalid_client`、シークレットとの併用なら `invalid_request` で拒否し、`client_id` が無ければアサーションの `sub` を使う（RFC 7521 §4.2）。mTLS のクライアント認証（RFC 8705 §2 の `tls_client_auth` と `self_signed_tls_client_auth`）は、証明書の照合を呼び出す側が済ませ、その結果を `ClientAuthContext.mutualTls`（`{ clientId, method }`）で渡す。リクエストがほかの認証情報を提示しておらず、`mutualTls.clientId` が `client_id` と同じなら、`extractClientCredentials` はその方式を返す（core は証明書を読まない）。登録する方式は `TokenClientInfo.tokenEndpointAuthMethods` の一覧で、省略すると `['client_secret_basic']`、`['none']` は public client（`isPublicTokenClient`）。`client_secret_basic` と `client_secret_post` のように複数の方式を並べられ、どの方式でも同じシークレットと比べる |
| private_key_jwt のステップ関数 | クライアントアサーション（RFC 7523 §3、OIDC Core 1.0 §9）の検証を、責務ごとの関数に分けたもの。`decodeClientAssertion`（JWS の分解。`crit` と空の署名を拒否）/ `validateClientAssertionAlg`（`none` と HS 系、登録した `token_endpoint_auth_signing_alg` と違う alg、受け付けない alg を拒否）/ `validateClientAssertionClaims`（`iss` と `sub` が client_id、`aud` にエンドポイントか issuer、`exp` / `nbf` / `iat` を既定 30 秒のずれで検査、`jti` 必須。個別の `validateClientAssertionSubject` / `validateClientAssertionAudience` / `validateClientAssertionTimes` / `requireClientAssertionJti` も公開）/ `loadClientAssertionKeys`（`ClientKeyResolver` の `private_key_jwt` の用途から kid で鍵を読む。`ClientJwksUriError` は固定文言の `invalid_client` に変える）/ `verifyClientAssertionSignature` / `consumeClientAssertionJti`（`ClientAssertionJtiStore` に client_id と `jti` を期限まで記録し、2 回目を拒否）。どの失敗も `invalid_client`。受け付ける alg は `SUPPORTED_CLIENT_ASSERTION_SIGNING_ALGS` |
| `hashClientSecret` / `verifyClientSecretHash` | client_secret を平文で持たずに登録するためのハッシュ（SHA-256、base64url）の作成と照合。`TokenClientInfo.clientSecretHash` に登録すると、`verifyClientSecret` は提示値のハッシュをこの値と比べる |
| 共通ステップ関数 | `validateGrantTypeSupported` / `resolveAuthenticatedTokenClient` / `validateClientGrantType` |
| authorization_code のステップ関数 | `resolveAuthorizationCode` / `validateAuthorizationCodeUnused` / `validateAuthorizationCodeClient` / `validateAuthorizationCodeExpiration` / `validateAuthorizationCodeRedirectUri` / `verifyAuthorizationCodePkce` / `consumeAuthorizationCode` / `buildValidatedAuthorizationCodeRequest` |
| refresh_token のステップ関数 | `resolveRefreshToken` / `validateRefreshTokenUnused` / `validateRefreshTokenClient` / `validateRefreshTokenExpiration` / `validateRefreshTokenIdleTimeout` / `validateRefreshTokenSession` / `validateRefreshTokenScope` / `buildValidatedRefreshTokenRequest` |
| client_credentials のステップ関数 | `validateClientCredentialsGrantAllowed` / `validateClientCredentialsConfidentialClient` / `resolveClientCredentialsScope` / `resolveClientCredentialsAudience` / `buildValidatedClientCredentialsRequest` / `buildClientCredentialsTokenResponse`（RFC 6749 §4.4 / OAuth 2.1 §4.2）。コンフィデンシャルクライアントだけに、クライアントが登録したスコープの範囲で、`sub` が `client_id` のアクセストークンを発行するための検証と組み立て。`openid` と `offline_access` は拒否し、`audience` は許可リストと照合する（外れれば `invalid_target`、RFC 8707 §2） |
| トークンレスポンス生成のステップ関数 | アクセストークンと ID トークンの発行。`buildAccessTokenPayload` / `computeAtHash` / `computeCHash` / `resolveAcrAmr` / `selectPreferredAcr` / `buildIdTokenPayload` / `applyRequestedIdTokenClaims` / `generateIdToken`。`computeCHash` は、Hybrid Flow で認可コードと一緒に返す ID Token の `c_hash` を `at_hash` と同じ求め方で計算する（OIDC Core 1.0 §3.3.2.11）。`applyRequestedIdTokenClaims` は、`claims` パラメータの `id_token` で個別に要求されたクレームを、End-User のクレームから ID Token に加える（OIDC Core 1.0 §5.5）。`buildAccessTokenPayload` の `acr` を指定すると、アクセストークンにも ID トークンと同じ `acr` が入る（RFC 9068 §2.2.1） |
| `createJwtAccessTokenIssuer` / `createOpaqueAccessTokenIssuer` | アクセストークン形式（JWT / Opaque）の切り替え |

### UserInfo Endpoint

| API | 役割 |
|---|---|
| UserInfo のステップ関数 | アクセストークン検証とクレーム応答（OIDC Core 1.0 §5.3）。`resolveUserInfoAccessToken` / `validateUserInfoTokenExpiration` / `validateUserInfoScope` / `validateUserInfoAudience` / `resolveUserInfoClaims` / `filterClaimsByScope` / `applyRequestedClaims` |
| `filterClaimsByScope` / `SCOPE_CLAIMS_MAP` | scope（`profile` / `email` / `address` / `phone`）別の標準クレームフィルタリング |
| `generateUserInfoJwt` | 署名付き UserInfo レスポンス（JWT）の生成 |

### Discovery / JWKS / Signing Keys

| API | 役割 |
|---|---|
| `buildProviderMetadata` | OpenID Provider Metadata の生成。`tokenEndpointAuthMethodsSupported` に `private_key_jwt` か `client_secret_jwt` があれば、`tokenEndpointAuthSigningAlgValuesSupported` は必須で空にできない（RFC 8414 §2。無いか空なら例外） |
| `exportPublicJwk` / `exportJwks` / `signingKeysToJwkSet` | 公開鍵の JWK / JWK Set 化 |
| `createCachedSigningKeyProvider` | 署名鍵プロバイダーの TTL 付きキャッシュラッパー。返す `CachedSigningKeyProvider` の `invalidate()` でキャッシュを捨てると、次の呼び出しから元のプロバイダーの新しい鍵を使う（運用中の鍵ローテーション。OIDC Core 1.0 §10.1.1） |
| `selectSigningKeyByAlg` | 登録鍵セットからのアルゴリズム別選択 |
| `assertHasRs256Key` / `assertKeyStrength` / `assertKidStrategyConsistent` | 鍵構成の整合性チェック |

### Introspection / Revocation

| API | 役割 |
|---|---|
| Introspection のステップ関数 | RFC 7662 準拠のトークン照会（クライアント認証必須）。`requireIntrospectionToken` / `requireIntrospectionClient` / `requireConfidentialIntrospectionCaller` / `resolveIntrospectionToken` / `isIntrospectionTokenActive` / `buildIntrospectionResponse`。`AccessTokenInfo.acr` を保存したアクセストークンには `acr` を返す（RFC 9470 §6.2） |
| Revocation のステップ関数 | RFC 7009 準拠のトークン失効（refresh 失効時は同一 grant のアクセストークンも cascade 失効）。`requireRevocationToken` / `requireRevocationClient` / `resolveRevocationTarget` / `validateRevocationTokenClient` / `revokeResolvedToken` / `revokeGrantAccessTokens` |

### Client Keys

| API | 役割 |
|---|---|
| `ClientKeyResolver` | クライアントが用途ごとに登録した公開鍵を返す口（`findClientKeys(clientId, purpose, hint?)`）。用途の `ClientKeyPurpose` は鍵を使う処理の名前で、`private_key_jwt`（クライアント認証。OIDC Core 1.0 §9）、`request_object`（署名付き Request Object。OIDC Core 1.0 §6.3.2）、`dpop`（DPoP proof。RFC 9449）などの文字列で、ほかの用途も足せる。鍵を使う処理は、保存先を知らずに自分の用途の鍵だけを受け取る。鍵の追加や削除がすぐ効くように、実装は呼ばれるたびに保存先を読む。任意の第 3 引数 `hint`（`ClientKeyLookupHint`）は検証する JWS の `kid` で、`jwks_uri` を登録したクライアントでは鍵を取り直す合図になる（OIDC Core 1.0 §10.1.1）。core で鍵を受け取るのは `resolveRequestObjectParams` と `loadClientAssertionKeys`（private_key_jwt）で、DPoP の検証は持たない |
| `createClientKeyResolver` | クライアントごとの「用途 → JWK Set」（`ClientKeysByPurpose`）を返す関数から `ClientKeyResolver` を作る。設定ファイルや環境変数に書いたクライアントの鍵のように、鍵をまとめて持つ保存先に使う。`hint` は無視する |
| `withClientJwksUriKeys` | `jwks_uri`（RFC 7591 §2）を登録したクライアントの鍵を返すように `ClientKeyResolver` を包む。`purposes` に含まれる用途で `findJwksUri(clientId)` が URI を返したら、`load(uri, hint)` の結果だけを返し、元の resolver の鍵は読まない。それ以外は元の resolver に任せる |
| `createClientJwksUriCache` | `jwks_uri` ごとに JWK Set を覚えておくキャッシュ。`load(uri, hint, options)` は期限内ならキャッシュから答え、期限切れなら取得する。見慣れない kid は、前回の取得から `refetchIntervalSeconds`（既定 30 秒）が過ぎていれば取り直す。期限内の取り直しが失敗したときは有効なキャッシュで答え、期限切れの鍵は使わない。設定は呼び出しごとに受け取る |
| `fetchClientJwkSet` | `jwks_uri` から JWK Set を 1 回取得する。宛先の検査、`redirect: 'manual'`（リダイレクトに従わない）、`AbortSignal.timeout()` によるタイムアウト（既定 3 秒）、本文の上限（既定 64 KiB）を持つ。`fetch` を注入でき、egress プロキシ経由の fetch に差し替えられる |
| `validateClientJwksUri` | `jwks_uri` の宛先の検査。https、フラグメントと userinfo の不在、`localhost` とループバック・私設・リンクローカルの IP リテラルでないことを確かめる。`{ allowInsecure: true }` で http とそれらの宛先を許す（開発用）。DNS 名の解決先は検査しない |
| `parseClientJwkSet` | 取得した文書を検査し、署名用の公開鍵だけに正規化する。秘密鍵か対称鍵を 1 つでも含む JWK Set は全体を拒否し、`use` が `sig` 以外の鍵、使える alg を決められない鍵、2048 ビット未満の RSA 鍵は捨てる |
| `resolveClientJwksTtlSeconds` | 応答の `Cache-Control: max-age`（`Age` を引く）から鍵を使う期限を決め、下限（既定 30 秒）と上限（既定 300 秒）に丸める。`no-store` と `no-cache` は下限、`max-age` が無ければ既定の 300 秒。下限を 0 にすると RFC 9111 のとおりに再利用しない |
| `DEFAULT_CLIENT_JWKS_URI_OPTIONS` / `ClientJwksUriError` / `isClientJwksUriError` | `jwks_uri` の取得とキャッシュの既定値（各関数の引数で 1 項目ずつ上書きできる）と、取得の失敗を表すエラー。`parseRequestObject` は `loadJwks` が投げたこのエラーを、理由を含まない固定文言（`the client jwks_uri could not be retrieved`）の `invalid_request_object` に変える |

`jwks_uri` を登録したクライアントの Request Object を検証する例です。生成先を `./oidc-provider` としています。

```ts
import {
  createClientJwksUriCache,
  createClientKeyResolver,
  resolveRequestObjectParams,
  withClientJwksUriKeys,
} from './oidc-provider/core/index.js';

// プロセスで 1 つ持つ。設定値は load() の呼び出しごとに渡す
const cache = createClientJwksUriCache();

const clientKeyResolver = withClientJwksUriKeys(createClientKeyResolver(lookupStoredKeys), {
  purposes: ['request_object'],
  findJwksUri: async (clientId) => (await findClient(clientId))?.jwksUri,
  load: (uri, hint) => cache.load(uri, hint, { maxTtlSeconds: 600 }),
});

const { effectiveParams } = await resolveRequestObjectParams(params, {
  // JOSE ヘッダーを検査した後で、ヘッダーの kid を手がかりに鍵を読む
  loadJwks: ({ kid }) => clientKeyResolver.findClientKeys(client.clientId, 'request_object', { kid }),
  requestObjectSigningAlg: client.requestObjectSigningAlg,
});
```

### Errors / Utilities

| API | 役割 |
|---|---|
| `AuthorizationError` / `TokenError` / `UserInfoError` / `IntrospectionError` / `RevocationError` | エンドポイント別のエラー表現（仕様準拠のエラーコード enum 付き） |
| `validateIdTokenHint` | `id_token_hint` の署名・クレーム検証 |
| `generateRandomString` | CSPRNG ベースのランダム文字列生成 |
| `sanitizeErrorDescription` | `error_description` の RFC 6749 §5.2 準拠サニタイズ |

## 関数を組み合わせる

検証の関数には、その処理に必要な値だけを渡せます。
たとえば有効期限の検証には `{ expiresAt: 1700000060 }` を、クライアントの照合には `{ clientId: 'client-1' }` を渡します。
ストアを受け取る関数も、読み取りなら `get`、削除なら `delete` のように、使うメソッドだけを求めます。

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

この例は、関数ごとの入力の例です。トークンを発行するフローの全体ではありません。
実際のフローでは、ストアから取得した認可コードについて、再利用、期限、クライアント、リダイレクト先、PKCE を検証し、コードを消費してからトークンを発行します。
再利用されたときにトークンを失効させる `validateAuthorizationCodeUnused` と、使用済みかどうかを判定するだけの `validateAuthorizationCodeNotUsed` は、ストレージの処理をどこで組み立てるかで選べます。

| 処理 | 個別に呼び出せる関数 |
|---|---|
| 認可パラメータの検証 | `validateSupportedResponseType`、`validateClientResponseType`、`requireAuthorizationScope`、`requireExplicitAuthorizationScope`、`validateAuthorizationScopeNotEmpty`、`parseScope`、`findUnregisteredClientScopes`、`validateOpenIdScope`、`parsePromptValues`、`validatePromptValues`、`validatePromptNoneNotCombined`、`validateMaxAge`、`validateDefaultMaxAge`、`parseAcrValues`、`validateAcrValues`、`requireCodeChallenge`、`requireCodeChallengeMethod`、`validateCodeChallengeMethod`、`validateS256CodeChallenge`、`resolveRedirectUri` |
| Request Object の反映 | `mergeRequestObjectParams`。署名を検証したクレームを渡す |
| 同意結果の適用 | `filterOfflineAccessScope`。判定した真偽値を渡す |
| 認可コードの検証 | `requireAuthorizationCode`、`requireStoredAuthorizationCode`、`validateAuthorizationCodeNotUsed`、`requireTokenRequestRedirectUri`、`validateAuthorizationCodeRedirectUriMatch`、`hasPkceBinding`、`requirePkceBinding`、`requireCodeVerifier`、`validateCodeVerifier`、`verifyCodeChallenge`、`verifyPkceCodeVerifier` |
| リフレッシュトークンの検証 | `requireRefreshToken`、`requireStoredRefreshToken`、`validateRefreshTokenNotUsed`、`requireRefreshTokenSession`、`validateRefreshTokenSessionSubject`、`parseScope`、`validateRefreshTokenScopeNotEmpty`、`validateRefreshTokenScopeWithinGrant`。ストアから読み取った値を渡す |
| client_credentials グラントの検証 | `validateClientCredentialsScopeAllowed`、`validateClientCredentialsScopeRegistered`。解析したスコープと、クライアントが登録したスコープを渡す |
| クライアント資格情報の処理 | `parseBasicClientCredentials`、`validateSingleClientAuthMethod`、`validateClientIdConsistency`、`requireClientId`、`selectPresentedClientAuthMethod`、`selectRegisteredClientAuthMethods`、`isPublicTokenClient`、`validateClientAuthMethodAllowed`、`requireClientSecret`、`verifyClientSecretValue`、`verifyClientSecretHash`、`extractClientAssertion`、`validateClientAssertionNotCombined`、`resolveClientAssertionClientId`。登録用のハッシュは `hashClientSecret` で作る |
| 認証トランザクション | `buildAuthTransaction`、`validateAuthTransactionExpiration`、`evaluateLoginFailure`、`computeAuthTransactionTtlSeconds`、`buildAuthorizationResponseParams`。保存も削除もしない |
| prompt=none の判定 | `requirePromptNoneSession`、`validatePromptNoneConsentGranted`。解決したセッションと、同意を照会した結果を渡す |
| 認可コードの発行 | `buildAuthorizationCodeData`。生成した認可コード、grantId、現在時刻を渡す |
| acr の要求値 | `selectRequestedAcrValues`、`selectPreferredAcr` |
| Introspection の活性判定 | `isAccessTokenActive`、`isRefreshTokenActive`。有効期限、使用済みのフラグ、現在時刻を渡す |
| クレームの値の照合 | `matchesRequestedClaimValue` |
| JWT の組み立て | `buildJoseHeader`、`encodeJwtSigningInput`、`signJwt`。クレームの検証と、署名鍵に合うアルゴリズムの選択は、呼び出す側が受け持つ |
| ID Token のペイロード検証 | `validateIdTokenIssuer`、`validateIdTokenExpiration`、`validateIdTokenAuthorizedParty` |
| ID Token hint の検証 | `decodeIdTokenHint`、`validateIdTokenHintHeader`、`selectIdTokenHintKeys`、`verifyIdTokenHintSignature`、`validateIdTokenHintIssuer`、`validateIdTokenHintAudience`、`validateIdTokenHintExpiration`、`validateIdTokenHintIssuedAt`、`requireIdTokenHintSubject` |

ID Token hint の関数を組み合わせるときは、表の順に検証し、すべて通ってからクレームを使ってください。
`decodeIdTokenHint` の結果は、まだ検証していない値です。デコードしただけでは、署名も発行者も確かめていません。
`validateIdTokenHint` は、これらの検証をまとめて実行します。

時刻を受け取る関数には、固定の値も、アプリケーションの時計も渡せます。
トークン、認可コード、再認証の時刻は Unix epoch の秒で、認証トランザクションの関数（`buildAuthTransaction`、`validateAuthTransactionExpiration`、`computeAuthTransactionTtlSeconds`）の時刻はミリ秒で渡します。

## Wiring Example

配線の実例としては CLI 生成コードそのものが最良のリファレンスです。`maronn-oidc generate hono` の出力（`endpoints/<endpoint>/pipeline.ts` と、ステップを 1 つずつ置いた `endpoints/<endpoint>/steps/`）では、機能単位のステップ関数を仕様の順に呼び出しています。検証の削除や独自ステップの挿入は、この呼び出しの並びを書き換えて行えます。
