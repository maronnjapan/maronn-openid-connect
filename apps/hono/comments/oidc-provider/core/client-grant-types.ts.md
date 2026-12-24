## clientAllowsGrantType

`grantType` が登録済みなら true を返す。

クライアントの `grantTypes` が登録されていなければ、既定の {@link DEFAULT_CLIENT_GRANT_TYPES}（`authorization_code` だけ）が登録されているものとして扱う。

@spec RFC 7591 §2

## clientAllowsRefreshTokenGrant

`refresh_token` が登録済みなら true を返す。

リフレッシュトークンを発行してよいかの判定に使う。
グラントタイプ `refresh_token` を登録していないクライアントの `grant_type=refresh_token` のリクエストは、`unauthorized_client` で拒否される（RFC 6749 §5.2）。
したがって、そのクライアントに発行しても使い道がなく、RFC 9700 §4.14 が最小限にとどめるよう求める長期間有効な認証情報を増やすだけになる。

@spec RFC 6749 §5.2
@spec RFC 9700 §4.14
