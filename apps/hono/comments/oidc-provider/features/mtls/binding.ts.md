## buildCertificateConfirmation

証明書の SHA-256 から、トークンの `cnf` の値を返す。

@spec RFC 8705 §3.1
@spec RFC 7800 §3.1

## readCertificateThumbprint

レコードの `cnf` から、束縛した証明書の SHA-256 を返す。

保存したトークンのレコードにも、JWT のクレームにも使える。
`cnf` がないか、`cnf` の `x5t#S256` が文字列でなければ `undefined` を返す（証明書に束縛されていない）。

@spec RFC 8705 §3.1
@spec RFC 8705 §3.2

## tlsClientCertificateBoundAccessTokensOf

クライアントが `tls_client_certificate_bound_access_tokens`（証明書束縛のアクセストークンを使う）を登録しているかを返す。

クライアントの `tlsClientCertificateBoundAccessTokens`（`config.ts` が `RegisteredClient` に足すメンバー）が `true` なら `true` を返す。
動的クライアント登録のクライアントは、登録したメタデータを `registrationMetadata` に `tls_client_certificate_bound_access_tokens` の名前で持つので、その値が `true` のときも `true` を返す。
どちらでもなければ `false` を返す（省略したときの既定値は `false`）。
真偽値の `true` だけを数え、文字列の `"true"` のような値は数えない。

@spec RFC 8705 §3.4

## rejectDpopProofOfCertificateBoundClient

証明書束縛を登録したクライアントのトークンリクエストに、DPoP proof が無いことを確かめる。

一つのトークンに付ける束縛は一つだけで、どちらに束縛するかはクライアントの登録で決まる。
証明書束縛を登録したクライアントが `DPoP` ヘッダーを送ったリクエストは、登録と提示が食い違うので拒否する。
ヘッダーの値は読まず、あるかどうか（`null` でないか）だけを見る。クライアント証明書を一緒に提示していても拒否する。

@spec RFC 8705 §3.4
@throws {MtlsError} `invalid_request`: `DPoP` ヘッダーがあるとき

## requireClientCertificate

証明書束縛を登録したクライアントのトークンリクエストに、クライアント証明書があることを確かめて返す。

証明書束縛を登録したクライアントには、束縛していないトークンを発行しない。
証明書の値を受け取れなかったリクエスト（`certificate` が `undefined`）は拒否する。

@spec RFC 8705 §3.4
@throws {MtlsError} `invalid_request`: クライアント証明書が無いとき

## validateCertificateBoundAccessToken

アクセストークンを束縛した証明書と、リクエストで提示された証明書が同じであることを確かめる。

証明書に束縛していないトークン（`boundThumbprint` が `undefined`）には、何も確かめない。
束縛しているトークンは、証明書が提示されていない、または提示された証明書の SHA-256 が違うリクエストを拒否する（MUST）。

@spec RFC 8705 §3
@throws {MtlsError} `invalid_token`: 証明書が無いとき、別の証明書のとき

## selectCertificateRefreshTokenConfirmation

発行するリフレッシュトークンを束縛する証明書の確認（`cnf`）を返す。

パブリッククライアントのリフレッシュトークンは、アクセストークンと同じ証明書に束縛する（RFC 8705 §4 の SHOULD）。
パブリッククライアントはクライアント認証をしないので、束縛しなければ、盗まれたリフレッシュトークンを別の証明書を持つ者が使えるためである。
コンフィデンシャルクライアントのリフレッシュトークンは、クライアント認証で送り手が限られているので束縛しない（`undefined` を返す）。

@spec RFC 8705 §4

## validateCertificateBoundRefreshToken

リフレッシュトークンを束縛した証明書と、トークンリクエストで提示された証明書が同じであることを確かめる。

証明書に束縛していないリフレッシュトークン（`boundThumbprint` が `undefined`）には、何も確かめない。
束縛しているリフレッシュトークンは、証明書が提示されていない、または提示された証明書の SHA-256 が違うリクエストを拒否する。
RFC 8705 はこのときのエラーコードを定めていないので、提示されたグラントが無効であることを表す `invalid_grant` にする（RFC 6749 §5.2）。

@spec RFC 8705 §4
@spec RFC 6749 §5.2
@throws {MtlsError} `invalid_grant`: 証明書が無いとき、別の証明書のとき
