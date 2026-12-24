## isAccessTokenActive

有効期限内で、`nbf` が未来でなければ true を返す。

アクセストークンの `expiresAt` が `now` 以前なら false を返す。
`notBefore`（`nbf`）が `now` より後なら、まだ使えないトークンなので false を返す。
時刻はすべて UNIX 時間の秒である。

@spec RFC 7662 §2.2

[^1]: `nbf`（使用を始めてよい時刻）が未来なら false を返す（RFC 7519 §4.1.5、RFC 7662 §2.2）。まだ有効になっていないトークンは、無効として報告しなければならない（MUST）。イントロスペクションは保存されたトークンの情報で判定するので、JWT のトークンにも JWT でないトークンにも同じ規則を当てはめる。

## isRefreshTokenActive

リフレッシュトークンが未使用で期限内なら true を返す。

`used` が true（ローテーションで使用済み）なら false を返し、`expiresAt` が `now` 以前でも false を返す。
時刻はすべて UNIX 時間の秒である。

@spec RFC 7662 §2.2

## buildAccessTokenResponse

有効なアクセストークンのレスポンスを返す。

保存済みのアクセストークンの情報から、`active: true` のイントロスペクションのレスポンスを組み立てる。
`token_type` は `Bearer` にし、`scope` は空白区切りの文字列にする。
`client_id`、`sub`、`exp` は常に含め、`iat`、`nbf`、`iss`、`jti`、`acr` は保存されているときだけ、`aud` は `audience` が空でないときだけ含める。
`scope` は、スコープが一つもないトークン（スコープを登録していないクライアントの `client_credentials` グラントのトークン）では含めない。
有効期限や `nbf` は確かめず、常に `active: true` を返す。

@spec RFC 7662 §2.2
@spec RFC 9470 §6.2

[^2]: `nbf` はレスポンスの任意のメンバーなので、保存されているときだけ含める（RFC 7662 §2.2）。
[^3]: `acr` はイントロスペクションのレスポンスのメンバーなので、保存されていれば含める（RFC 9470 §6.2）。リソースサーバーは、トークンが自己完結型でなくても、エンドユーザーがどう認証されたかを確かめられる。

## buildRefreshTokenResponse

有効なリフレッシュトークンのレスポンスを返す。

保存済みのリフレッシュトークンの情報から、`active: true` のイントロスペクションのレスポンスを組み立てる。
`token_type` は `refresh_token` にし、`scope` は空白区切りの文字列にする。
`client_id`、`sub`（`subject` の値）、`exp` は常に含め、`iat`、`iss` は保存されているときだけ含める。
`aud`、`nbf`、`jti`、`acr` は含めない。
ローテーションで使用済みか、期限切れかは確かめず、常に `active: true` を返す。

@spec RFC 7662 §2.2

## requireIntrospectionToken

`token` パラメータがあればその値を返す。

`token` は、イントロスペクションのリクエストで必須のパラメータである（RFC 7662 §2.1）。

@spec RFC 7662 §2.1
@throws {IntrospectionError} `invalid_request`: `token` がないか空文字列のとき

## requireIntrospectionClient

認証済みのクライアント ID があればそのまま返す。

イントロスペクションエンドポイントは、呼び出し元のクライアント認証を求める（RFC 7662 §2.1）。

@spec RFC 7662 §2.1
@throws {IntrospectionError} `invalid_client`: `authenticatedClientId` が空文字列のとき

## requireConfidentialIntrospectionCaller

呼び出し元がパブリッククライアントなら拒否する。

イントロスペクションでは、トークンの走査（有効なトークンを探して手当たり次第に問い合わせること）を防ぐため、呼び出し元の認可が必要である（RFC 7662 §2.1）。
認証されていないイントロスペクションのリクエストは、拒否しなければならない（RFC 9701 §5 の MUST）。
`tokenEndpointAuthMethods: ['none']` で登録されたパブリッククライアントは、公開情報である `client_id` を示すだけでクライアント認証の処理を通るので、それを認証済みとして扱うと、誰でもトークンを走査できてしまう。
そのため、登録した方式が `none` の呼び出し元を `invalid_client` で拒否する。

トークンの失効のエンドポイントには使わない（RFC 7009 §2.1 は、パブリッククライアントによる失効のリクエストを正当なものとして認めている）。

@spec RFC 7662 §2.1
@spec RFC 9701 §5
@throws {IntrospectionError} `invalid_client`: 登録した方式が `none` のとき（ステータスコードは 401 で、`WWW-Authenticate` ヘッダーを付ける）
@throws {Error} 登録で `none` をほかの方式と並べているとき（{@link isPublicTokenClient}）

[^4]: 登録した方式が `none` なら `invalid_client` を投げる。方式が登録されていなければ、既定の `client_secret_basic`（コンフィデンシャルクライアント）として扱う（OIDC Core 1.0 §9、RFC 7591 §2）。

## resolveIntrospectionToken

提示されたトークンをストアから探し、種別と情報を返す。

`token_type_hint` は探す順のヒントで、外れてもほかの種別を探さなければならない（RFC 7662 §2.1）。
`token_type_hint` が `refresh_token` のときだけリフレッシュトークン、アクセストークンの順に探し、それ以外（`access_token`、未知の値、未指定）はアクセストークン、リフレッシュトークンの順に探す。
`refreshTokenResolver` を渡さなければ、アクセストークンだけを探す。

@spec RFC 7662 §2.1

## isIntrospectionTokenActive

見つけたトークンが有効なら true を返す。

RFC 7662 §2.2 の `active` は、トークンがまだ有効期限内で、失効していないことを表す。
- アクセストークンは、`exp` を過ぎているか、`nbf` が未来なら false を返す（{@link isAccessTokenActive}）
- リフレッシュトークンは、ローテーションで使用済み（`used`）か、`exp` を過ぎていれば false を返す（{@link isRefreshTokenActive}）

@spec RFC 7662 §2.2

## buildIntrospectionResponse

有効なトークンのレスポンスを組み立てて返す。

トークンの種別に合わせて、RFC 7662 §2.2 のレスポンスのクレームを組み立てる。
任意のクレーム（`iat`、`nbf`、`aud`、`iss`、`jti`）と、アクセストークンの `acr`（RFC 9470 §6.2）は、保存されていなければ省く。
常に `active: true` を返すので、無効なトークンにはこの関数を使わず、{@link INACTIVE_INTROSPECTION_RESPONSE} を返す。

@spec RFC 7662 §2.2
