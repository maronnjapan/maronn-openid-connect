## loginRequestOf

GET `/login` のリクエストから、ログイン画面の表示に使う値を取り出して返す。

取り出すのは、`Cookie` ヘッダーの値と、URL のクエリにある `transaction_id` の値のすべてである。

## loginSubmissionOf

POST `/login` のリクエストから、ログインフォームの送信の値を取り出して返す。

取り出すのは、`loginRequestOf()` の値、フォームの送信元を示す `Origin` と `Sec-Fetch-Site` のヘッダーの値、フォームの `transaction_id`、`csrf_token`、`username`、`password` である。
フォームの本文は一度だけ読む。
本文をフォームとして読めないときは、どのフィールドも空文字列にする。
