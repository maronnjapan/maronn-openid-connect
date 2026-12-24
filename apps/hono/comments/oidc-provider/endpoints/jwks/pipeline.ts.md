## handleJwksRequest

公開鍵の JWK Set を HTTP レスポンスにして返す。

## serveJwks

JWKS のステップを順に呼び、公開鍵の JWK Set を返すレスポンスの記述を返す。

[^1]: An empty key set (or a key that cannot be exported) is a configuration problem of the OP, never the caller's.
