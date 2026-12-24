## selectRegisteredClientAuthMethods

クライアントが使ってよい認証方式の一覧を返す。

`tokenEndpointAuthMethods` が登録されていれば、その複製を返す。
登録されていなければ、既定の `client_secret_basic` だけの一覧を返す。

@spec OIDC Core 1.0 §9
@spec RFC 7591 §2
@throws {Error} 登録で `none` をほかの方式と並べているとき（パブリッククライアントかどうかが決まらないため）

## isPublicTokenClient

パブリッククライアントなら true を返す。

パブリッククライアントは登録した方式が `none` のクライアントで、クライアント認証をせず、`client_id` だけで自分を示す。
方式が登録されていなければ、既定の `client_secret_basic` として扱うので false を返す。

@spec OAuth 2.1 §2.4
@spec RFC 7591 §2
@throws {Error} 登録で `none` をほかの方式と並べているとき（{@link selectRegisteredClientAuthMethods}）
