## issueConsentedAuthorizationCode

認可コードを発行してストアに保存する。

まずトランザクションをストアから削除し（同じトランザクションで認可コードを二度発行しないため）、許可するスコープに対して認可コードを発行する。
認可コードの有効期間は `config.authorizationCodeTtl` 秒（既定では 300 秒）である。
トランザクションが束縛の確認（`cnf`。DPoP の `dpop_jkt`、RFC 9449 §10）を持てば、それも認可コードのレコードに入れる。
認可レスポンスのパラメータ、認可コードのデータ、許可したスコープを返す。

`transaction.scope` は、認可リクエストを検証したときに `applyOfflineAccessPolicy` を通っている。
`offline_access` を許可できるか（OIDC Core 1.0 §11 の `prompt=consent` と、クライアントが登録した `grant_types` に `refresh_token` があること）はそこで決まっているので、ここでは絞り直さない。

@spec OIDC Core 1.0 §3.1.2.5
@spec OIDC Core 1.0 §3.1.3.1
@spec RFC 9449 §10

[^1]: スコープの方針（エンドユーザーごとの絞り込みを書く scopes.ts の `resolveGrantableScopes()`）を適用する。スコープを外しても、リクエストを失敗にはせず、許可するスコープを狭めるだけである。認可サーバーは要求より狭いスコープを発行してよく、許可したスコープはトークンレスポンスで伝わるためである（RFC 6749 §3.3）。
[^2]: 認可リクエストを鍵に束縛したとき（DPoP の `dpop_jkt`、RFC 9449 §10）は、トランザクションの `cnf` を認可コードのレコードに引き継ぐ。DPoP の機能が、トークンエンドポイントでこの `cnf` と DPoP proof の鍵を照らし合わせられるようにするためである。
