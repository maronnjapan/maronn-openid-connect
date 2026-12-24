## presentsRegisteredSubject

提示された証明書が、`tls_client_auth` のクライアントの登録した主体を持つかどうかを返す。

次の順に確かめ、どれかに当たれば `false` を返す。
- 証明書の `chainVerified` が `true` でない。この方式は検証済みのチェーンに頼るので（RFC 8705 §2.1）、TLS 終端がチェーンを検証したと伝えられた証明書だけを比べる。`certificatePolicy.trustVerifiedClientCert` は既定で `false` である
- クライアントが主体をちょうど一つ登録していない（{@link registeredCertificateSubjectOf}）
- 証明書の値が証明書そのもの（`der`）を持たない。SAN を読めない
- 証明書の SAN に、登録した主体と同じ項目が無い（{@link matchesRegisteredSubject}）

@spec RFC 8705 §2.1
@spec RFC 8705 §2.1.2

## registeredCertificateSubjectOf

クライアントが登録した証明書の主体を返す。

主体は、4 種類の SAN のメタデータ（{@link CERTIFICATE_SUBJECT_METADATA}）のどれか一つで登録する。
設定やデータベースに登録したクライアントは `RegisteredClient` のメンバー（`tlsClientAuthSanDns` など）で、動的クライアント登録のクライアントは `registrationMetadata` のメタデータ（`tls_client_auth_san_dns` など）で持つ。同じ種類を両方で持つときは、メンバーの値を使う。

クライアントは主体をちょうど一つ使う（RFC 8705 §2.1.2 の MUST）。
一つも登録していないとき、二つ以上の種類を登録しているとき、登録した値が空でない文字列でないときは `undefined` を返す（そのクライアントは `tls_client_auth` で認証できない）。
主体の DN（`tls_client_auth_subject_dn`）は読まない。

@spec RFC 8705 §2.1
@spec RFC 8705 §2.1.2

## matchesRegisteredSubject

証明書の SAN に、登録した主体と同じ項目があるかどうかを返す。

登録した種類と同じ種類の項目だけを比べ、どれか一つが同じなら `true` を返す。
- `dns`、`uri`、`email`: 文字列が完全に同じときだけ同じとする。大文字と小文字の違いも、違う値として扱う。同じ文字列が別の種類の項目にあっても、同じとしない
- `ip`: 登録した文字列をバイト列に直し（{@link parseIpAddress}）、証明書の `iPAddress` のバイト列と比べる（RFC 8705 §2.1.2、RFC 5952 §8）。IPv6 の省略の仕方や大文字と小文字が違っても、同じアドレスなら同じとする。IP アドレスとして読めない登録は、どの項目とも同じとしない

@spec RFC 8705 §2.1.2
@spec RFC 5952 §8

## parseIpAddress

IP アドレスの文字列を、バイト列（IPv4 は 4 バイト、IPv6 は 16 バイト）に直して返す。

コロンを含む文字列は IPv6 として、含まない文字列は IPv4 として読む。
- IPv4: ドットで区切った 4 つの 10 進数（0〜255）。先頭に余分な 0 を付けた数（`01` など）は受け付けない
- IPv6: コロンで区切った 16 進数（1〜4 桁）のグループ。`::` での省略（一か所だけ）と、末尾を IPv4 の形で書く書き方（`::ffff:192.0.2.1`）を受け付ける。大文字と小文字は区別しない
ゾーン（`%eth0`）、角括弧、ポート、前後の空白を含む文字列は読まない。
読めないときは `undefined` を返す。

@spec RFC 8705 §2.1.2
@spec RFC 5952 §8
@spec RFC 4291 §2.2

## parseIpv4Address

IPv4 のアドレスの文字列（ドットで区切った 4 つの 10 進数）を 4 バイトに直して返す。読めないときは `undefined` を返す。

## parseIpv6Address

IPv6 のアドレスの文字列を 16 バイトに直して返す。読めないときは `undefined` を返す。

`::` は一か所だけ使え、一つ以上の 0 のグループを表す（RFC 4291 §2.2）。
`::` が無いときはグループがちょうど 8 つ、あるときは 7 つ以下でなければならない。

@spec RFC 4291 §2.2

## ipv6GroupsOf

IPv6 のアドレスの、`::` で分けた片側を、16 ビットのグループの並びにして返す。

空の文字列は、グループを持たない。
`last` が `true`（アドレスの末尾の側）のときだけ、最後の部分を IPv4 の形で書いてよく、二つのグループになる。
1〜4 桁の 16 進数でない部分があれば `undefined` を返す。

@spec RFC 4291 §2.2
