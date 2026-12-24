## isFormUrlEncoded

フォーム形式の `Content-Type` なら true を返す。

`contentType`（`Content-Type` ヘッダーの値）の `;` より前を小文字にし、前後の空白を除いてから `application/x-www-form-urlencoded` と比べる。
そのため、`charset` などのパラメータが付いていても true を返す。
デバイス認可リクエストのボディは、この形式でなければならない（RFC 8628 §3.1 の MUST、RFC 6749 §3.2.1）。

@spec RFC 8628 §3.1
@spec RFC 6749 §3.2.1

## parseDeviceAuthorizationRequest

ボディと `Authorization` ヘッダーを読み取って返す。

リクエストボディのパラメータを `params` に、`Authorization` ヘッダーの値（ないときは空文字列）を `authorization` に入れて返す。

@spec RFC 8628 §3.1
@spec RFC 6749 §3.1
@throws {DeviceAuthorizationEndpointError} `invalid_request`: `Content-Type` が `application/x-www-form-urlencoded` でないとき、または同じパラメータが 2 回以上あるとき（ステータスは 400）。
@throws {Error} ボディを読めなかったとき（500 の `server_error` で応答する）

[^1]: 同じパラメータの繰り返しは禁じられている（RFC 6749 §3.1 の MUST NOT）ので、ボディを文字列のまま読む。`URLSearchParams` の要素を順にたどれば重複を検出でき、最後の値だけが黙って残ることもない。
