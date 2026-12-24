## respondPar

レスポンスの JSON を、キャッシュを禁止して返す。

`Cache-Control: no-cache, no-store` と `Pragma: no-cache` を付け、ステップが指定したヘッダー（`WWW-Authenticate` など）を加えて、指定のステータスコードで応答する（RFC 9126 §2.2）。

@spec RFC 9126 §2.2
