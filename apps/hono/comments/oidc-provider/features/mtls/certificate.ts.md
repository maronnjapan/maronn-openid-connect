## readClientCertificate

リクエストの値から、クライアント証明書の値を読んで返す。

`Client-Cert` ヘッダー（RFC 9440 §2.2）の値は、証明書の DER を base64 にして両側をコロンで囲んだものである。
その DER の SHA-256 を、パディングのない base64url にして `x5tS256` に入れ（RFC 8705 §3.1）、DER そのものを `der` に入れる。
`chainVerified` は既定で `false` にする。RFC 9440 には、TLS 終端がチェーンを検証したかどうかを伝える方法が無いためである。
前段で外部の同名ヘッダーを除き、検証済みの証明書だけを受け取れる場合に限り、`certificatePolicy.trustVerifiedClientCert` を `true` にする。
ヘッダーが無いとき、値がこの形でないとき（二つの値を並べたもの、base64 として読めないもの、中身が空のもの）は、証明書が無いものとして `undefined` を返す。
証明書の中身（X.509）は解析せず、署名もチェーンも検証しない。

@spec RFC 9440 §2.1
@spec RFC 9440 §2.2
@spec RFC 8705 §3.1

## decodeClientCertHeader

`Client-Cert` ヘッダーの値から、証明書の DER を取り出して返す。

値は、base64 を両側のコロンで囲んだ一つの Byte Sequence でなければならない（RFC 9440 §2.1）。
前後の空白は無視する。
ヘッダーが無いとき（`null`）、この形でないとき、base64 として読めないとき、復号した中身が空のときは `undefined` を返す。

@spec RFC 9440 §2.1
@spec RFC 8941 §3.3.5

## certificateThumbprintOf

証明書の DER の SHA-256 を、パディングのない base64url にして返す。

返す値は、証明書束縛のアクセストークンの `cnf` の `x5t#S256` の値で、改行も空白も含まない。

@spec RFC 8705 §3.1
