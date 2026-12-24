## validatePayload

ペイロードのクレームが不正なら `Error` を投げる。

次のどれかに当てはまると `Error` を投げる:
- `iss`、`sub`、`iat` のどれかがない（`iss` と `sub` は空文字列も拒否する）。
- `aud` がない、配列でない、または空の配列である。
- `exp` がない、または 60 秒を超えて過ぎている。

[^1]: 必須のクレームがあることを確かめる。
[^2]: `aud` が空でない配列であることを確かめる。`aud` は JWT のアクセストークンを受け取るリソースサーバーを示すので、空の値は不正である（RFC 9068 §3）。
[^3]: `exp` が過ぎていないことを確かめる（時計のずれとして 60 秒まで許容する）。

## validateAccessTokenExpiration

`exp` がないか期限切れなら `Error` を投げる。

`expiration` が `undefined` か `null` のとき、または `now - leeway` より前のときに `Error` を投げる。
`now` と `leeway` は秒で渡し、`leeway` には時計のずれとして許容する幅を渡す。

@spec RFC 9068 §2.2
@spec RFC 7519 §4.1.4

## generateAccessToken

ペイロードを検証し、署名した JWT を返す。

必須のクレーム（`iss`、`sub`、`aud`、`exp`、`iat`）が欠けているとき、`aud` が空の配列のとき、`exp` が 60 秒を超えて過ぎているときは、`Error` を投げる。
ヘッダーの `alg` は秘密鍵のアルゴリズムから決め、`typ` は `at+jwt` にし、`kid` は `keyId` を渡したときだけ付ける。

対応する署名アルゴリズム（JWA の名前と暗号方式）は次のとおりである:
- RS256、RS384、RS512: SHA-256、SHA-384、SHA-512 を使う RSASSA-PKCS1-v1_5。OpenID Connect と OAuth 2.1 で広く使われている標準のアルゴリズムである。
- ES256、ES384、ES512: P-256、P-384、P-521 の曲線と SHA-256、SHA-384、SHA-512 を使う ECDSA。楕円曲線暗号による高速で安全な署名方式で、こちらを推奨する。

RSASSA-PKCS1-v1_5 と ECDSA 以外の鍵を渡すと `Error` を投げる。

@spec RFC 9068 §2.1

[^4]: ペイロードのクレームを検証する。
[^5]: 秘密鍵に合う `alg` と、`typ` が `at+jwt` の JOSE ヘッダーを組み立てる。`typ` を `at+jwt` にするのは、リソースサーバーがアクセストークンと ID トークン（`typ` が `JWT`）を区別できるようにするためである（RFC 9068 §2.1）。
