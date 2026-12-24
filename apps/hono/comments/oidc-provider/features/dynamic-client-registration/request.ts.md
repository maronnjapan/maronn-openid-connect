## registrationRequestHeadersOf

登録リクエストから、`Authorization`、`Content-Type`、`Content-Length` のヘッダーの値を取り出す。

ボディは読まない。

## registrationRequestBodyOf

登録リクエストのボディの文字列を読んで返す。

ボディは一度だけ読む。
読めなかったときは `null` を返す。
