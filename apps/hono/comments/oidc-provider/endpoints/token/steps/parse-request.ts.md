## isTokenRequestParams

パラメータの `grant_type` が文字列なら true を返す。

true のとき、TypeScript はパラメータを `TokenRequestParams` として扱う（型の絞り込み）。
オブジェクトでない値と、必須の `grant_type` がない値には false を返す。

## isFormUrlEncoded

`Content-Type` がフォームの形式なら true を返す。

トークンリクエストのボディは `application/x-www-form-urlencoded` でなければならない（MUST）。
メディアタイプは大文字と小文字を区別せず（RFC 9110 §8.3.1）、`; charset=UTF-8` のようなパラメータが付くことがあるので、値を小文字にし、最初の `;` から後ろを捨ててから比べる。

@spec RFC 6749 §4.1.3
@spec RFC 6749 付録 B
@spec OIDC Core 1.0 §3.1.3.1

## parseTokenRequest

ボディと `Authorization` ヘッダーの値を解析して返す。

引数は、リクエストから取り出したままの値である（`tokenRequestOf()`、request.ts）。
ボディはフォームの形式（`application/x-www-form-urlencoded`）として読み、パラメータの名前と値の組にして返す。
`Authorization` ヘッダーがなければ、空文字列を返す。

次のリクエストは、トークンのパラメータとして使う前に、`TokenEndpointError`（400、`invalid_request`）を投げて拒否する。
- ボディが `application/x-www-form-urlencoded` でない。
- 同じパラメータが繰り返されている。
- `grant_type` がない。

@spec RFC 6749 §4.1.3
@spec RFC 6749 §3.2
@spec OIDC Core 1.0 §3.1.3.1
@throws {Error} ボディを読めなかったとき（500 の `server_error` で応答する）

[^1]: ボディが `application/x-www-form-urlencoded` でなければ（`multipart/form-data` や `application/json` など）、解析する前に `invalid_request` で拒否する（RFC 6749 §4.1.3、OIDC Core 1.0 §3.1.3.1）。解析する前に拒否するので、フォームでないボディがトークンのパラメータとして使われることはない。
[^2]: 同じパラメータが繰り返されていたら、`invalid_request` で拒否する（RFC 6749 §3.2）。繰り返された値を最後の一つにまとめず、生のボディを `URLSearchParams` で順に読み、重複した名前を見つける。
