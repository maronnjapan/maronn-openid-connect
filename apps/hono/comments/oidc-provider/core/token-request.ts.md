## TokenClientResolver.findClient

登録済みのクライアントを返す（なければ `null`）。

## AuthorizationCodeResolver.findAuthorizationCode

認可コードの保存済みの情報を返す（なければ `null`）。

## AuthorizationCodeResolver.revokeAuthorizationCode

認可コードを使用済みにする。

## AuthorizationCodeResolver.revokeTokensByGrantId

グラント ID が同じトークンをすべて失効させる。

## RefreshTokenResolver.resolve

リフレッシュトークンの情報を返す（なければ `null`）。

## RefreshTokenResolver.revokeRefreshToken

リフレッシュトークンを使用済みにする。

## RefreshTokenResolver.revokeTokensByGrantId

グラント ID が同じトークンをすべて失効させる。

## validateGrantTypeSupported

`grant_type` が OP の対応する値か検証して返す。

`grant_type` がないか空文字列なら、`TokenError`（`invalid_request`）を投げる。
`authorization_code` と `refresh_token` 以外の値と、`supportedGrantTypes` にない値には、`TokenError`（`unsupported_grant_type`）を投げる（RFC 6749 §5.2）。
`supportedGrantTypes` の既定値は `authorization_code` と `refresh_token` で、ここから外したグラントタイプは、実装されていても拒否する（機能を止める切り替えとして使う）。

ここで確かめるのは OP 全体で対応しているかどうかで、クライアントごとの許可（{@link validateClientGrantType}、`unauthorized_client`）とは別に確かめる。

@spec RFC 6749 §5.2
@throws {TokenError} `invalid_request`: `grant_type` がないとき
@throws {TokenError} `unsupported_grant_type`: OP が対応していないグラントタイプのとき

## resolveAuthenticatedTokenClient

提示された `client_id` の登録済みクライアントを返す。

`authenticatedClientId` には、`extractClientCredentials()` がリクエストから取り出したクライアント ID を渡す。
クライアント ID が空のとき（認証情報が提示されていないとき）と、`clientResolver.findClient()` がクライアントを返さないときは、`TokenError`（`invalid_client`）を投げる（RFC 6749 §5.2）。
シークレットの照合は、ここでは行わない。

@spec RFC 6749 §5.2
@throws {TokenError} `invalid_client`: クライアント ID が空のとき、またはクライアントが登録されていないとき

## validateClientGrantType

クライアントが登録していない `grant_type` を拒否する。

クライアントの `grantTypes` に `grantType` がなければ、`TokenError`（`unauthorized_client`）を投げる。
認証したクライアントがそのグラントタイプを使う許可を持たないときのエラーコードは `unauthorized_client` である（RFC 6749 §5.2）。
`grantTypes` を登録していないクライアントには、既定値の `["authorization_code"]` を当てはめる（OIDC Dynamic Client Registration 1.0 §2、RFC 7591 §2）。

OP 全体で対応していないグラントタイプは {@link validateGrantTypeSupported} が `unsupported_grant_type` で拒否するので、ここではクライアントごとの許可だけを確かめる。

@spec RFC 6749 §5.2
@spec OIDC Dynamic Client Registration 1.0 §2
@spec RFC 7591 §2
@throws {TokenError} `unauthorized_client`: クライアントがそのグラントタイプを登録していないとき
