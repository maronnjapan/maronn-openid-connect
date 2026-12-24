## createProviderStores

SQL のテーブルに読み書きする OP のストアを返す。

返すのは、トランザクション、認可コード、アクセストークン、リフレッシュトークン、ログインの結果、ブラウザのセッションとそこでログインしたクライアント、同意、ユーザー、外部の ID プロバイダでのログイン、使用済みのクライアントアサーションの `jti`、PAR の要求、動的に登録したクライアントのストアである。
テーブルは `schema.sql` で定義したもので、SQL 文はすべて `db` で実行する。
認可コードとトークンは、値そのものではなく SHA-256 のハッシュ（`hashKey()`）で保存し、そのハッシュで探す。

返したストアの `authCodeStore.consume()` と `refreshTokenStore.consume()` は、`is_used` を `FALSE` から `TRUE` に変える一つの条件付きの `UPDATE` を実行し、変わった行がなければ `TokenError`（`invalid_grant`）を投げる。
同時に届いた二つのリクエストのうち、行を変えられた一方だけがトークンを受け取る（OAuth 2.1 §4.1.2）。

[^1]: 認可リクエストの内容は `authentication_requests` に、フローの状態は `transactions` に保存する。
[^2]: ログイン（`auth_users`）の `auth_type` として、ユーザーの外部アカウントの ID プロバイダ名を返し、外部アカウントがなければ `password` を返す。外部の ID プロバイダでのログイン（Google でのログインなど）で作られたユーザーにはパスワードがなく、`registerUser()`（`users.ts`）は外部アカウントを紐付けない。そのため、パスワードのあるユーザーに利用者が外部アカウントを紐付けない限り、ユーザーのログインの方法は一つに決まる。
[^3]: ログインの結果（`auth_users`）は、`/login` から `/consent` へトランザクションごとに渡す。
[^4]: 外部の ID プロバイダのアカウントに紐付いたユーザーの ID を返し、紐付けがなければ `undefined` を返す。
[^5]: 外部アカウントの最初のログインで、新しいランダムな ID のユーザーを作ってアカウントを紐付け、紐付いたユーザーの ID を返す。同じアカウントの最初のログインが同時に二つ届いても、`UNIQUE (provider, provider_sub)` によって紐付けは一つだけ残る。紐付けを書けなかったリクエストは、自分が作ったユーザーを消し、先に紐付いたユーザーの ID を返す。
[^6]: 外部の ID プロバイダから受け取ったクレームを、ユーザーの行に保存する。`email` と `email_verified` はそれぞれの列に、ほかのクレームは JSON にして `claims` に入れる。`password_hash` は変えない。
[^7]: ユーザーは `users` テーブルから読み書きする。ユーザーは `registerUser()`（`users.ts`）で登録する。
[^8]: トランザクションが待っている外部の ID プロバイダでのログインは、トランザクションの `upstream_auth_requests` の行に保存し、`nonce` で探す。行はトランザクションに一つなので、新しいログイン画面の `nonce` が古い画面の `nonce` を置き換える。`find()` はトランザクションの有効期限で絞るので、トランザクションが期限切れになると行は見つからなくなる。
[^9]: 使用済みの `jti` は、`client_id` と `jti` の組のキーのハッシュで `client_assertion_jtis` の行に覚える（RFC 7523 §3）。期限切れの同じキーの行を消してから、`ON CONFLICT DO NOTHING` で入れ、行を足せたときだけ初めての `jti` とする。一つの文で入れるので、同じキーの二つのリクエストのうち、行を足せるのは一方だけである。

## nowSeconds

現在の時刻をエポック秒（整数）で返す。

## userClaims

`users` の行からクレームを組み立てて返す。

`sub` には引数の `sub` を使い、ほかのクレームは `claims` の列の JSON から取る。
行に `email` があるときだけ、`email` と `email_verified`（`is_verified` の列）を加える。

## withoutPrefix

`key` の先頭の `prefix` を取り除いて返す。

`prefix` で始まらない `key` は、そのまま返す。

## joinScope

スコープの配列を空白区切りの文字列にして返す。

`access_tokens` の `scope` の列に保存する値で、スコープがなければ `null`（列では `NULL`）を返す。

## splitScope

空白区切りのスコープを配列にして返す。

`NULL` の列と空文字列には、空の配列を返す。

## sqlBoolean

真偽値を SQL の `TRUE` か `FALSE` で返す。

`TRUE` と `FALSE` は、SQLite、D1、PostgreSQL のどれでも使える。
数値をバインドすると、PostgreSQL のドライバによっては `BOOLEAN` として扱われないので、リテラルで書く。

## toBoolean

読み出した `BOOLEAN` の列の値を真偽値にして返す。

PostgreSQL は `true` か `false` を、SQLite は `1` か `0` を返すので、`true` と、数値にすると 1 になる値を真とみなす。

## hashKey

値の SHA-256 ハッシュを base64url で返す。

認可コードとトークンは、この値で保存して探す。
パディングは付けない。

## pushedRequestOf

PAR の保存行から認可リクエストと受け付けた時刻、有効期限を復元する。
