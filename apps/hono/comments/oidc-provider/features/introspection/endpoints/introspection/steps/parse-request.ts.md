## isFormUrlEncoded

`Content-Type` がフォームの形式なら true を返す。

値を小文字にし、最初の `;` より前（メディアタイプ）が `application/x-www-form-urlencoded` と一致するかを見るので、大文字と小文字の違いと、`charset` などのパラメータは無視する。

## parseIntrospectionRequest

ボディと `Authorization` ヘッダーを読み取って返す。

ボディはフォームの形式（`application/x-www-form-urlencoded`）として読み、パラメータの名前と値の組にして返す。
同じパラメータが繰り返されていたときは、最後の値を使う。
`Authorization` ヘッダーがなければ、空文字列を返す。
ボディが `application/x-www-form-urlencoded` でなければ、`IntrospectionEndpointError`（400、`invalid_request`）を投げる（RFC 7662 §2.1）。

@spec RFC 7662 §2.1
@throws {Error} ボディを読めなかったとき（500 の `server_error` で応答する）
