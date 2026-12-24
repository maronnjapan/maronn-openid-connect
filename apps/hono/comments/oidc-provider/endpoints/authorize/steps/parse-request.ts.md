## collectUniqueParams

パラメータを集め、重複した名前があればそれも返す。

認可リクエストでは、同じパラメータを繰り返せない（OIDC Core 1.0 §3.1.2.1、RFC 6749 §3.1）。
`Object.fromEntries(searchParams)` は重複した名前の最後の値を黙って残すので、`response_type=code&response_type=token` のようなリクエストを通してしまう。
そのため、パラメータを一つずつ調べ、すでに出た名前に出会った時点で、そこまでのパラメータと重複した名前（`duplicateKey`）を返す。

## parseAuthorizationRequestParams

クエリかボディからパラメータを読み取って返す。

`POST` ならボディから、それ以外（`GET`）ならクエリから読み取る。
`POST` の `Content-Type` が `application/x-www-form-urlencoded` で始まらなければ、`null` を返す。
重複した名前は、`collectUniqueParams()` が `duplicateKey` に入れて返す。

@throws `POST` の `Content-Type` は正しいのに本文を読めなかったとき（`body` が `null`）は、`Error` を投げる。
@spec OIDC Core 1.0 §3.1.2.1
@spec OIDC Core 1.0 §13.2

[^1]: `POST` は `application/x-www-form-urlencoded` で送る必要があるので、そうでなければ `null` を返す（OIDC Core 1.0 §13.2）。
[^2]: 重複した名前を `URLSearchParams` で見つけられるよう、ボディは文字列のまま受け取る。フォームとして解析した値は、重複した名前を黙って一つにまとめてしまう。

## parseAuthorizationRequest

認可リクエストを解析し、パラメータを返す。

次のリクエストには、パラメータの代わりに `bad_request` の結果（`invalid_request`）を返す。
- `POST` で、ボディが `application/x-www-form-urlencoded` でない。
- 同じパラメータが繰り返されている。
- `client_id` が無い。

まだトランザクションが無いので、これらには画面ではなく JSON の OAuth のエラーレスポンスで応答する。
リクエストの値は、縁のマッパー（request.ts の `rawAuthorizationRequestOf()`）が取り出したものを受け取る。

@spec OIDC Core 1.0 §3.1.2.1
@spec OIDC Core 1.0 §13.2
@spec RFC 6749 §3.1

[^3]: 同じパラメータが繰り返されていれば、`bad_request` の結果を返す（OIDC Core 1.0 §3.1.2.1、RFC 6749 §3.1）。
