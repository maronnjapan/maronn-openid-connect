## BuildRegisteredClientOptions.generateClientId

テスト用の注入点。省略時の既定は
generateClientId: () => `dcr-${generateRandomString(16)}`（128 ビット乱数）、
generateClientSecret: () => generateRandomString(32)（256 ビット乱数、43 文字）。

## buildRegisteredClient

検証済みのメタデータから登録レコードを作って返す。

`token_endpoint_auth_method` が `none` のクライアントはシークレットを持てない（RFC 6749 §2.1 のパブリッククライアント）ので、`clientType` を `'public'` にする。
それ以外のクライアントはコンフィデンシャルクライアントで、`client_secret` で認証する方式（`clientSecretAuthMethods`、既定は {@link CLIENT_SECRET_AUTH_METHODS}）を登録したクライアントにだけ、256 ビットのシークレットを発行する。
`private_key_jwt` のように鍵で認証する方式のクライアントは、コンフィデンシャルクライアントだがシークレットを持たない。

既定では、`client_id` は `dcr-` のあとに 16 バイト（128 ビット）の乱数の base64url を続けた値、シークレットは 32 バイトの乱数の base64url で、`clientIdIssuedAt` には現在時刻（秒）を入れる。
これらは `options` の `generateClientId`、`generateClientSecret`、`now` で差し替えられる。

@spec RFC 6749 §2.1

## buildClientRegistrationResponse

登録レコードから 201 のレスポンスボディを作って返す。

ボディはスネークケースの JSON オブジェクトで、`client_id` と `client_id_issued_at`、シークレットを発行したときは `client_secret` と `client_secret_expires_at` を入れ、そのあとに登録したメタデータ（既定値を適用したあとの値、`software_statement`、独自のメタデータを含む）をすべて入れる。
登録したメタデータをすべて返すことは、RFC 7591 §3.2.1 の要求（MUST）である。
`client_secret_expires_at` は `client_secret` を発行したときだけ必須（REQUIRED）で、値の 0 は有効期限がないことを表す。

`registration_access_token` と `registration_client_uri` は返さない。
RFC 7592 はこの機能の対象外であり、OIDC Dynamic Client Registration 1.0 §3.2 の「両方を返すか、どちらも返さないか」という MUST に従って、どちらも返さない側を選んでいる。

@spec RFC 7591 §3.2.1
@spec OIDC Dynamic Client Registration 1.0 §3.2
