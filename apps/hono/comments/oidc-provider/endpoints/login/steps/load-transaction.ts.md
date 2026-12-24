## loadTransaction

Return the cookie transaction only when the URL and any submitted IDs match.

トランザクションの ID は、`/authorize` が設定したトランザクションの Cookie（cookies.ts の `buildTransactionCookie()`）から読み、トランザクションはストアから読み込む（`loadTransactionById()`）。
Cookie の値と、URL のクエリにある `transaction_id` の値は、`reference` で受け取る。
Cookie がないとき、トランザクションが見つからないとき（すでに終わったものを含む）、期限切れのときは、代わりに表示するエラー（ステータスコード 400）を返す。

@throws ストアの読み込みで `AuthTransactionError` 以外のエラーが起きたときは、それをそのまま投げる。
@spec OIDC Core 1.0 §3.1.2.3

## loadTransactionById

ID でトランザクションをストアから読み込んで返す。

ID がすでに分かっているとき（Google でのログインのコールバックなど）に使う。
トランザクションが見つからないとき（すでに終わったものを含む）と期限切れのときは、代わりに表示するエラー（ステータスコード 400）を返す。

@throws ストアの読み込みで `AuthTransactionError` 以外のエラーが起きたときは、それをそのまま投げる。
