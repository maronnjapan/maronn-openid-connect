## selectTokenSigningKeys

アクセストークンと ID トークンの署名鍵を選んで返す。

アクセストークンには、登録された鍵のうち最初の鍵を使う（`SigningKeyProvider` では、新しいトークンには最初の鍵で署名すると決めている）。
ID トークンには、クライアントが `id_token_signed_response_alg` に登録した `alg` の鍵を使い、登録がなければ RS256 の鍵を使う（OIDC Dynamic Client Registration 1.0 §2）。
その `alg` の鍵がなければ、サーバーの設定の誤りとして `TokenEndpointError`（500、`server_error`）を投げる。

@spec OIDC Dynamic Client Registration 1.0 §2

[^1]: 新しいトークンには、登録された鍵のうち最初の鍵で署名する（`SigningKeyProvider` の決まり）。
[^2]: ID トークンの署名鍵として、`alg` がクライアントの `id_token_signed_response_alg` と一致する鍵を選ぶ（OIDC Dynamic Client Registration 1.0 §2）。 - `id_token_signed_response_alg` を登録していないクライアントには、仕様の既定の RS256 を使う。 - その `alg` の鍵が登録されていなければ、サーバーの設定の誤り（`server_error`）にする。
