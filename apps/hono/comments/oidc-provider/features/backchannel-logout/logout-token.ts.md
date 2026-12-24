## selectLogoutTokenSigningKey

クライアントの ID トークンを署名する鍵を、ログアウトトークンの署名鍵として返す。

トークンエンドポイントの `selectTokenSigningKeys()`（`select-signing-keys` のステップ）が ID トークンの鍵を選ぶのと同じ規則で選ぶ。
クライアントが `id_token_signed_response_alg` に登録した `alg` の鍵を、ID トークンの署名鍵（`idTokenSigningKeys`）の先頭から選ぶ。
登録がなければ、設定の `requiredResponseSigningAlg` の `alg` を、それもなければ RS256 を使う。
設定の `requiredResponseSigningAlg` とクライアントの `alg` が食い違うときは、トークンエンドポイントがそのクライアントに ID トークンを発行しないので、`Error` を投げる。
その `alg` の鍵がないときも `Error` を投げる（core の `selectSigningKeyByAlg()`）。

@spec OIDC Back-Channel Logout 1.0 §2.4
@spec OIDC Dynamic Client Registration 1.0 §2
@throws {Error} 設定の `requiredResponseSigningAlg` とクライアントの `alg` が食い違うとき、またはその `alg` の鍵がないとき

## signLogoutToken

クライアントに送るログアウトトークンを署名して返す。

claim は logout-token-claims.ts の `buildLogoutTokenClaims()` で組み立てる。
`iss` は設定の `issuer`、`aud` はクライアントの `client_id`、`iat` は `issuedAt`、`exp` は `issuedAt` に `backchannelLogoutConfig.logoutTokenExpiresIn`（既定 120 秒）を足した時刻、`jti` は 32 バイトの乱数である。
`events` には、バックチャネルのログアウトのイベントを空のオブジェクトで入れる。
`sub` と `sid` は、渡された値を両方入れ、`nonce` は入れない。
`subject` は、そのクライアントの ID トークンの `sub` と同じ値を、`sid` は ID トークンの `sid` と同じ値を渡す。

`signingKey` は、そのクライアントの ID トークンの署名鍵（`selectLogoutTokenSigningKey()`）である。
ヘッダーには、ID トークンと同じに、鍵から求めた `alg` と、鍵の ID の `kid` を入れ、`typ` は `logout+jwt` にする。
型を ID トークンと分けるのは、ログアウトトークンを ID トークンとして受け取らせないためである。

@spec OIDC Back-Channel Logout 1.0 §2.4
@spec RFC 8725 §3.11
