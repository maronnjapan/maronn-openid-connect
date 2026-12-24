## respondIntrospection

レスポンスを、キャッシュさせずに返す。

`Cache-Control: no-store` と `Pragma: no-cache` と、レスポンスに指定されたヘッダーを付ける（RFC 7662 §2.2）。
`text` があればそれをそのままボディにして返し（RFC 9701 の署名付き JWT）、なければ `body` を JSON にして返す。

@spec RFC 7662 §2.2
