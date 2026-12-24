## persistAccessToken

アクセストークンのレコードをストアに保存する。

キーはアクセストークンの文字列で、レコードは UserInfo、イントロスペクション、失効の各エンドポイントが読む。
有効期限（`expiresAt`）は、発行時刻に設定の `accessTokenExpiresIn` を足した時刻にする。

`iat`、`nbf`、`audience`、`issuer`、`acr` は、イントロスペクションのレスポンスで返せるように保存する。
`grantId` はこのトークンを元の認可のグラントに結び付け、認可コードが再利用されたときに、同じグラントのほかのトークンと一緒に失効させられるようにする（OAuth 2.1 §4.1.2）。
機能（dpop）がトークンを鍵に束縛したときは、確認の `cnf` と `token_type` も保存する。

@spec RFC 7662 §2.2
@spec RFC 9068 §2.2
@spec OIDC Core 1.0 §5.5
@spec RFC 9470 §6.2
@spec RFC 9449 §6.2
