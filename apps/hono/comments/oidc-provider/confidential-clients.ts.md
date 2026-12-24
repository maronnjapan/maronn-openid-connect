## acceptedClientAuthMethods

クライアントの認証方式の一覧から、OP が受け付けるものだけを返す。

設定の `requireConfidentialClients` が `true` のときは、パブリッククライアントの方式（`none`）を除く。
`false`（既定）のときは、一覧をそのまま返す。
ディスカバリーの `token_endpoint_auth_methods_supported` と、動的クライアント登録が受け付ける `token_endpoint_auth_method` に使う。

@spec FAPI 2.0 Security Profile §5.3.2.1
@spec RFC 6749 §2.1

## isPublicClientRejected

クライアントが、OP の受け付けないパブリッククライアントかどうかを返す。

設定の `requireConfidentialClients` が `true` で、クライアントがパブリッククライアントのときに `true` を返す。
パブリッククライアントは、登録した認証方式に `none` があるクライアントと、`clientType` が `public` のクライアントである。
認証方式を登録していないクライアントは、既定の `client_secret_basic` のクライアントなので、パブリッククライアントではない（OIDC Dynamic Client Registration 1.0 §2）。

@spec FAPI 2.0 Security Profile §5.3.2.1
@spec RFC 6749 §2.1
