## AccessTokenIssuer.issue

アクセストークン文字列を発行する。

## createJwtAccessTokenIssuer

JWT のアクセストークンを発行するオブジェクトを作る。

作ったオブジェクトの `issue()` は、`ctx.payload` を `ctx.privateKey` で署名した JWT を返す。
`ctx.privateKey` がなければ `Error` を投げる。
`ctx.payload` に `nbf` がなければ、`iat` と同じ値を入れてから署名する。
クレームの検証とヘッダーの組み立ては `generateAccessToken()` が行い、必須のクレームが欠けているときや、`exp` が 60 秒を超えて過ぎているときは、そこで `Error` を投げる。

## createOpaqueAccessTokenIssuer

不透明なアクセストークンを発行するオブジェクトを作る。

作ったオブジェクトの `issue()` は、`byteLength` バイトの乱数を base64url で符号化した文字列を返す。
渡された `payload` は使わないので、トークンの文字列にはクレームが含まれない。
`byteLength` が正の整数でなければ、オブジェクトを作る前に `Error` を投げる。

不透明なトークンの文字列には `exp` が含まれないため、有効期限はストアのレコードの `expiresAt` だけで決まる。
そのため呼び出し側は、ストアに保存する `expiresAt` を、レスポンスの `expires_in` から求まる有効期限と同じ値にする必要がある。
両者を別々の `Date.now()` から計算すると、値がずれる。
`expires_in` は実際の有効期間を表す値でなければならない（RFC 6749 §5.1、OAuth 2.1 §3.2.3）。

@spec RFC 6749 §5.1
@spec OAuth 2.1 §3.2.3
