## parseRegistrationRequest

JSON のボディからメタデータを読み取って返す。

`body` は、ハンドラがリクエストから読んだボディの文字列である（`registrationRequestBodyOf()`、request.ts）。
メディアタイプと、`Content-Length` が宣言する大きさは、ボディを読む前のステップ（`checkRegistrationRequestHeaders()`）が確かめている。
`Content-Length` の値は偽れるので、最終的な判定は、ボディそのものの UTF-8 のバイト数で `parseClientRegistrationBody()` が行う。
`parseClientRegistrationBody()` は JSON の形も確かめ、`software_statement`（RFC 7591 §2.3）をそれ以外のメタデータから分けて返す。

@spec RFC 7591 §3.1
@throws {ClientRegistrationError} `invalid_client_metadata`: ボディが上限のバイト数を超えるとき、JSON として読めないとき、JSON のオブジェクトでないとき
@throws {ClientRegistrationError} `invalid_software_statement`: `software_statement` が文字列でないとき
@throws {Error} ボディを読めなかったとき（500 の `server_error` で応答する）
