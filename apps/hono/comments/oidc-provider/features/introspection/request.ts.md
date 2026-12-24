## introspectionRequestOf

イントロスペクションリクエストから、`Content-Type` と `Authorization` のヘッダーの値と、ボディの文字列を取り出す。

ボディは一度だけ読む。
読めなかったときは、ボディを `null` にする。
