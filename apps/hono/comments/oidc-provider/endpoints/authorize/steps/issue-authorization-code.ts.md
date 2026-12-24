## issueAuthorizationCodeResponse

認可コードを発行し、それを含む認可レスポンスを返す。

画面の要らないリクエスト（`prompt=none`、または以前に同意したエンドユーザーの SSO）から呼ばれる。
トランザクションを削除してから認可コードを作り、ストアに保存する。
トランザクションが束縛の確認（`cnf`。DPoP の `dpop_jkt`、RFC 9449 §10）を持てば、それも認可コードのレコードに入れる。
同意リゾルバに `recordGrant` があれば、エンドユーザー、クライアント、グラント ID の組を記録する。
機能のどれかがブラウザのセッションをクライアントに示すときは、セッションにクライアントを記録する（`recordLoggedInClient()`）。

機能が成功の認可レスポンスに足すパラメーターと Cookie（Session Management の `session_state` など、`sessionResponseExtrasOf()`）は、パラメーターを認可レスポンスに入れ、Cookie を結果に付ける。

レスポンスタイプに応答する機能（インプリシットフローの `id_token` など）があれば、ここでは認可コードを発行せず、その機能のハンドラの結果を返す。
そのときは、ID トークンに入れる `sid`（`idTokenSidOf()`）と、機能が成功の認可レスポンスに足すものをハンドラに渡し、ハンドラが結果を返した後で、セッションにクライアントを記録する。

`transaction.scope` は、認可リクエストの検証で `applyOfflineAccessPolicy()` を通した後の値である。
`offline_access` を残すかどうか（OIDC Core 1.0 §11 の `prompt=consent` と、クライアント登録の `grant_types` に `refresh_token` があるか）はそこで判定済みなので、ここではスコープを絞り直さない。

@spec OIDC Core 1.0 §3.1.2.5
@spec OIDC Core 1.0 §3.1.3.1
@spec RFC 9207 §2
@spec RFC 9449 §10
@spec OIDC Back-Channel Logout 1.0 §2.3
@spec OpenID Connect Session Management 1.0 §2

[^1]: 機能が応答するレスポンスタイプ（インプリシットフローの `id_token` や `id_token token` など、OIDC Core 1.0 §3.2）なら、その機能のハンドラの結果を返す。ハンドラは、その機能の `feature.ts` の `authorize.responseTypes` に登録したものである。有効な機能の一覧はハンドラでは読まないので、ID トークンの `sid` はここで決めて渡す。機能が成功の認可レスポンスに足すもの（Session Management 1.0 §2 の `session_state` など）も、同じ理由でここで決めて渡す。ハンドラは発行できないときに投げるので、結果が返ればクライアントにグラントを渡している。そこでセッションにクライアントを記録する（Back-Channel Logout 1.0 §2.3）。
[^2]: トランザクションを削除し、認可コードに入れる値を取り出す。削除を認可コードの発行より前に行い、同じトランザクションから二度発行されないようにする。
[^3]: 認可リクエストを鍵に束縛したとき（DPoP の `dpop_jkt`、RFC 9449 §10）は、トランザクションの `cnf` を認可コードのレコードに引き継ぐ。DPoP の機能が、トークンエンドポイントでこの `cnf` と DPoP proof の鍵を照らし合わせられるようにするためである。
[^4]: ログアウトのエンドポイントがこのセッションを終えるときに知らせるため、セッションにクライアントを記録する（Back-Channel Logout 1.0 §2.3）。
[^5]: 機能が成功の認可レスポンスに足すパラメーターと Cookie を読む（Session Management 1.0 §2 の `session_state` など）。パラメーターはレスポンスモードが応答を組み立てる前に入れるので、JARM でも署名した JWT に入る。
