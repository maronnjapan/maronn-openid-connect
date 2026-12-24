## respondToken

レスポンスを、キャッシュさせない JSON で返す。

`Cache-Control: no-store` と `Pragma: no-cache` と、レスポンスに指定されたヘッダーを付け、ボディを JSON にしてそのステータスコードで返す。
トークンレスポンスもエラーレスポンスも、キャッシュさせてはならない（MUST NOT）ためである。

@spec RFC 6749 §5.1
@spec RFC 6749 §5.2
