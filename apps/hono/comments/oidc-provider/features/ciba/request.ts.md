## backchannelAuthenticationRequestOf

バックチャネル認証リクエストから、`Content-Type` と `Authorization` のヘッダーの値と、ボディの文字列を取り出す。

ボディは一度だけ読む。
読めなかったときは、ボディを `null` にする。

## cibaDeviceRequestOf

GET `/ciba` のリクエストから、認証デバイスの画面の表示に使う値を取り出して返す。

取り出すのは、`Cookie` ヘッダーの値である。
ヘッダーがなければ、値を `null` にする。

## cibaLoginSubmissionOf

POST `/ciba/login` のリクエストから、ログインフォームの送信の値を取り出して返す。

取り出すのは、`cibaDeviceRequestOf()` の値と、フォームの `login_transaction_id`、`csrf_token`、`username`、`password` である。
フォームの本文は一度だけ読む。
本文をフォームとして読めないときは、どのフィールドも空文字列にする。

## cibaDecisionSubmissionOf

POST `/ciba/approve` のリクエストから、承認か拒否のフォームの送信の値を取り出して返す。

取り出すのは、`cibaDeviceRequestOf()` の値と、フォームの `auth_req_id`、`csrf_token`、`decision` である。
フォームの本文は一度だけ読む。
本文をフォームとして読めないときは、どのフィールドも空文字列にする。
