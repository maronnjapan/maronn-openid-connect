## deviceAuthorizationRequestOf

デバイス認可リクエストから、`Content-Type` と `Authorization` のヘッダーの値と、ボディの文字列を取り出す。

ボディは一度だけ読む。
読めなかったときは、ボディを `null` にする。

## deviceUserCodeQueryOf

GET `/device` のリクエストから、クエリの `user_code` を取り出して返す。

`verification_uri_complete` に付いている値で、無ければ空文字列を返す。

## deviceUserCodeSubmissionOf

POST `/device` のリクエストから、ユーザーコードの送信の値を取り出して返す。

取り出すのは、`Cookie` ヘッダーの値と、フォームの `user_code` である。
フォームの本文は一度だけ読む。
本文をフォームとして読めないときは、フィールドを空文字列にする。

## deviceLoginSubmissionOf

POST `/device/login` のリクエストから、ログインフォームの送信の値を取り出して返す。

取り出すのは、`Cookie` ヘッダーの値と、フォームの `user_code`、`csrf_token`、`username`、`password` である。
フォームの本文は一度だけ読む。
本文をフォームとして読めないときは、どのフィールドも空文字列にする。

## deviceDecisionSubmissionOf

POST `/device/approve` のリクエストから、承認と拒否のフォームの送信の値を取り出して返す。

取り出すのは、`Cookie` ヘッダーの値と、フォームの `user_code`、`csrf_token`、`decision` である。
フォームの本文は一度だけ読む。
本文をフォームとして読めないときは、どのフィールドも空文字列にする。
