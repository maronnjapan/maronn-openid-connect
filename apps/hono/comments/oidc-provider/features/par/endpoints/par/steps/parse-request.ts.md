## isFormUrlEncoded

フォーム形式のメディアタイプなら true を返す。

`Content-Type` の値の `;` より前の部分を小文字にして `application/x-www-form-urlencoded` と比べるので、`charset` などのパラメータが付いていても true を返す。
プッシュされた認可リクエストのボディは `application/x-www-form-urlencoded` でなければならない（RFC 9126 §2.1）。

@spec RFC 9126 §2.1

## parsePushedAuthorizationRequest

パラメータと `Authorization` ヘッダーの値を返す。

ボディが `application/x-www-form-urlencoded` でなければ、400 の `invalid_request` を投げる（RFC 9126 §2.1）。
同じ名前のパラメータが 2 回以上あるときも、400 の `invalid_request` を投げる（RFC 6749 §3.1）。
`Authorization` ヘッダーがなければ、その値として空文字列を返す。

@spec RFC 9126 §2.1
@spec RFC 6749 §3.1
@throws {ParEndpointError} 400 の `invalid_request`: ボディがフォームの形式でないとき、または同じパラメータが繰り返されたとき
@throws {Error} ボディを読めなかったとき（500 の `server_error` で応答する）

[^1]: 生のボディを読み、`URLSearchParams` で順にたどって、繰り返されたパラメータを見つける。リクエストのパラメータは繰り返してはならない（RFC 6749 §3.1）ので、最後の値だけを黙って残す読み方はしない。
