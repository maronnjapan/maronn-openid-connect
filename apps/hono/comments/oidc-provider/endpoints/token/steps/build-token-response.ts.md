## buildTokenResponse

トークンレスポンスのボディを組み立てて返す。

ステータスは 200 で、ボディには `access_token`、`token_type`（`Bearer`。機能が鍵に束縛したトークンは束縛の `token_type`）、`expires_in`（設定の `accessTokenExpiresIn`）、`id_token`、`scope`（許可したスコープを空白で区切った文字列）、`refresh_token` を入れる。
ID トークンやリフレッシュトークンを発行しなかったときは、その値が `undefined` になり、JSON にするときにメンバーごと省かれる。

@spec OIDC Core 1.0 §3.1.3.3
@spec RFC 6749 §5.1
@spec RFC 9449 §5
