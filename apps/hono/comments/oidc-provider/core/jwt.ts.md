## buildJoseHeader

`alg` と `typ` を持つ JOSE ヘッダーを返す。

`keyId` が空でないときだけ `kid` を加える。
鍵に合う `alg` を選ぶのは呼び出し側である。

@spec RFC 7515 §4.1

## encodeJwtSigningInput

ヘッダーとペイロードから JWS の署名入力を作って返す。

それぞれを `JSON.stringify()` で JSON の文字列にし、UTF-8 のバイト列を base64url で符号化して、`.` でつなぐ。
クレームの値は検証しない。

@spec RFC 7515 §5.1

## signJwt

ヘッダーとペイロードに署名し、JWT の文字列を返す。

返す値は JWS のコンパクト形式（署名入力と、base64url で符号化した署名を `.` でつないだ文字列）である。
署名のアルゴリズムは `privateKey` のアルゴリズムで決まり、ヘッダーの `alg` は参照しないので、鍵に合う `alg` をヘッダーに入れておくのは呼び出し側である。
クレームも検証しないので、検証は呼び出し側が済ませておく。
RSASSA-PKCS1-v1_5 と ECDSA 以外の鍵には `Error` を投げる。
