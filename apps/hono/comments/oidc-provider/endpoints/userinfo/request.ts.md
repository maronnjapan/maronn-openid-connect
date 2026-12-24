## userInfoRequestOf

UserInfo リクエストから、メソッド、`Authorization` と `Content-Type` のヘッダーの値、ボディの文字列を取り出す。

ボディを読むのは POST のときだけで、一度だけ読む。
POST でなければボディを空文字列にし、読めなかったときは `null` にする。
