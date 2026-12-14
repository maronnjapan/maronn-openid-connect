# 認証局が発行した証明書でクライアントを認証する（tls_client_auth）

mTLS（RFC 8705）の機能 `mtls` に、クライアント認証の方式 `tls_client_auth`（RFC 8705 §2.1）を足す。
クライアントは、証明書そのものではなく、証明書に入っている主体を一つ登録する。
主体は、SAN（subject alternative name）の 4 種類（`tls_client_auth_san_dns`、`tls_client_auth_san_uri`、`tls_client_auth_san_ip`、`tls_client_auth_san_email`）のどれかである。
OP は、TLS 終端がチェーンを検証したと伝えられた証明書の SAN を、登録した主体と比べる。
主体の DN（`tls_client_auth_subject_dn`）での照合は足していない。

OP はチェーンを検証しない。検証したかどうかは、証明書の値を OP に渡す関数（`readClientCertificate()`）が `chainVerified` で伝える。
既定の関数は常に `false` を返すので、生成したままの OP では、この方式で認証できるクライアントは無い。
使う利用者が、TLS 終端に合わせてその関数を書き換える。

パイプラインは変えていない。`self_signed_tls_client_auth` の対応で足した `mtls` のブロック（`authenticateMtlsClient()`）が、二つの方式を確かめる。
この変更メモは、新しく足した関数（主体の読み取りと照合、SAN の読み取り）を説明する。
前からある関数に足した変更は、最後の節にまとめた。

対応の記録は、台帳の `tls-client-auth` にある。

## presentsRegisteredSubject <!-- hono:oidc-provider/features/mtls/subject.ts#presentsRegisteredSubject nextjs:app/_oidc-provider/features/mtls/subject.ts#presentsRegisteredSubject -->

提示された証明書が、`tls_client_auth` のクライアントの登録した主体を持つかを、一か所で決めるために足した。

- 最初に `chainVerified` を見る。`true` でなければ、SAN を読まずに `false` を返す。この方式は検証済みのチェーンに頼るので（RFC 8705 §2.1）、検証していない証明書の SAN は、誰でも作れる値でしかない
- `chainVerified` は `=== true` で比べる。書き換えた読み取りの関数が真偽値でない値を返しても、認証に通さないためである
- 証明書の値が DER（`der`）を持たなければ `false` を返す。`der` は省略できるメンバーで、読み取りの関数を、証明書そのものを渡さない TLS 終端に合わせて書き換えた OP では無いことがある
- エラーは投げない。`false` を返すと、呼び出す側（`authenticateMtlsClient()`）が認証の結果を作らず、後のクライアント認証のステップが `invalid_client` で拒否する

## registeredCertificateSubjectOf <!-- hono:oidc-provider/features/mtls/subject.ts#registeredCertificateSubjectOf nextjs:app/_oidc-provider/features/mtls/subject.ts#registeredCertificateSubjectOf -->

クライアントが登録した主体を、登録の仕方によらず同じ形で読むために足した。

- 静的に登録したクライアントは `RegisteredClient` のメンバー（`tlsClientAuthSanDns` など）で、動的クライアント登録のクライアントは `registrationMetadata` のメタデータ（`tls_client_auth_san_dns` など）で主体を持つ。証明書束縛の登録（`tlsClientCertificateBoundAccessTokensOf()`）と同じ読み方にした
- 主体がちょうど一つでないクライアントには `undefined` を返す。RFC 8705 §2.1.2 は、主体をちょうど一つ使うことを MUST で定めている。二つあるクライアントを、どちらかに合えば通すようにはしない。どれを期待するかが決まらないためである
- 種類を数えてから、値の形を確かめる。値が空の文字列の主体と、正しい主体を一つずつ持つクライアントは、二つ持つものとして `undefined` になる
- `tls_client_auth_subject_dn` は読まない。DN で登録したクライアントは、主体を持たないものとして扱う

## matchesRegisteredSubject <!-- hono:oidc-provider/features/mtls/subject.ts#matchesRegisteredSubject nextjs:app/_oidc-provider/features/mtls/subject.ts#matchesRegisteredSubject -->

登録した主体と、証明書の SAN の比べ方を決める関数として足した。

- 登録した種類と同じ種類の項目とだけ比べる。同じ文字列が別の種類の項目にあっても、一致としない。`tls_client_auth_san_dns` は「dNSName の項目の値」と定められている（RFC 8705 §2.1.2）
- DNS 名、URI、メールアドレスは、文字列が完全に同じときだけ一致とする。大文字と小文字をそろえず、ワイルドカードも展開しない。RFC 8705 は、登録する値を「証明書の SAN の項目の値」そのものとしていて、書き方の違いを吸収する規則を定めていない
- IP アドレスだけは、登録した文字列をバイト列に直して比べる（RFC 8705 §2.1.2、RFC 5952 §8）。IPv6 は同じアドレスに書き方がいくつもあるためである
- IPv4 のアドレスと、それを IPv6 に写したアドレス（`::ffff:192.0.2.10`）は、バイト列の長さが違うので一致としない

## parseIpAddress, parseIpv4Address, parseIpv6Address, ipv6GroupsOf <!-- hono:oidc-provider/features/mtls/subject.ts#parseIpAddress hono:oidc-provider/features/mtls/subject.ts#parseIpv4Address hono:oidc-provider/features/mtls/subject.ts#parseIpv6Address hono:oidc-provider/features/mtls/subject.ts#ipv6GroupsOf nextjs:app/_oidc-provider/features/mtls/subject.ts#parseIpAddress nextjs:app/_oidc-provider/features/mtls/subject.ts#parseIpv4Address nextjs:app/_oidc-provider/features/mtls/subject.ts#parseIpv6Address nextjs:app/_oidc-provider/features/mtls/subject.ts#ipv6GroupsOf -->

登録した IP アドレスの文字列を、証明書の `iPAddress` と比べられるバイト列に直すために足した。

- ランタイムの API（Node.js の `net` など）を使わずに書いた。生成する OP は、エッジランタイムでも動かすためである
- 認証のとき（`matchesRegisteredSubject()`）と、動的クライアント登録の検査（`registeredSubjectMetadataOf()`）の両方が呼ぶ。登録のときに読めた値だけが、認証のときに比べられる
- 受け付ける書き方を狭くした。IPv4 は、先頭に余分な 0 を付けた数を受け付けない（8 進数として読む実装があり、同じ文字列が別のアドレスを指しうる）。IPv6 は、ゾーン、角括弧、ポート、前後の空白を受け付けない
- プレフィックス長を付けた書き方（`192.0.2.0/24`）は読まない。主体は一つのアドレスで、範囲ではない
- 読めない文字列には `undefined` を返す。エラーは投げない

## readSubjectAlternativeNames, subjectAltNameOf <!-- hono:oidc-provider/features/mtls/x509.ts#readSubjectAlternativeNames hono:oidc-provider/features/mtls/x509.ts#subjectAltNameOf nextjs:app/_oidc-provider/features/mtls/x509.ts#readSubjectAlternativeNames nextjs:app/_oidc-provider/features/mtls/x509.ts#subjectAltNameOf -->

証明書の DER から SAN を読むために足した。OP が証明書の中身を読むのは、ここだけである。

- X.509 のライブラリを足さず、SAN の拡張（OID 2.5.29.17）までの道だけを辿る読み取りを書いた。生成する OP の依存を増やさず、エッジランタイムでも動かすためである。Web Crypto には、証明書から拡張を読む API が無い
- 署名、有効期限、発行者、主体の DN は読まない。それらを確かめるのは TLS 終端である。この関数が返す値を信じてよいのは、呼び出す側が `chainVerified` を先に確かめているからである
- 辿れない証明書は、SAN を持たないものとして扱い、エラーを投げない。壊れた証明書を送ったリクエストは、ほかの認証の失敗と同じ `invalid_client` になる
- 証明書（Certificate）の要素が、渡されたバイト列の終わりでちょうど終わることを求める。後ろに余りのバイトがある値は読まない
- SAN の拡張を二つ持つ証明書は、SAN を持たないものとして扱う。RFC 5280 §4.2 が禁じている形で、どちらを読むかで結果が変わるためである
- 4 種類のほかの項目（`otherName`、`directoryName` など）は読み飛ばす。ASCII でないバイトを含む項目と、4 バイトでも 16 バイトでもない `iPAddress` も読み飛ばす。読み飛ばしても、ほかの項目は返す

## readDerElement, childrenOf, asciiOf, sameBytes <!-- hono:oidc-provider/features/mtls/x509.ts#readDerElement hono:oidc-provider/features/mtls/x509.ts#childrenOf hono:oidc-provider/features/mtls/x509.ts#asciiOf hono:oidc-provider/features/mtls/x509.ts#sameBytes nextjs:app/_oidc-provider/features/mtls/x509.ts#readDerElement nextjs:app/_oidc-provider/features/mtls/x509.ts#childrenOf nextjs:app/_oidc-provider/features/mtls/x509.ts#asciiOf nextjs:app/_oidc-provider/features/mtls/x509.ts#sameBytes -->

SAN の読み取りが使う、DER の要素の読み取りと、バイト列の小さな関数として足した。

- `readDerElement()` は、要素が親の中身に収まっていることを必ず確かめる。リクエストのヘッダーから来たバイト列を読むので、長さを偽った値で、配列の外を読みに行かないようにするためである
- 長さを決めない形（0x80）と、4 バイトを超える長さは読まない。DER には無い形と、証明書にはありえない大きさである
- タグ番号が 31 以上の要素（タグが複数バイト）は読まない。証明書の SAN までの道には現れない
- `childrenOf()` は、途中の要素を読めなければ、読めた分も返さない。一部だけ読めた証明書の SAN で認証しないためである
- `asciiOf()` は、0x7f を超えるバイトを含む項目を文字列にしない。SAN の 3 種類の項目は ASCII だけを持つ（RFC 5280 §4.2.1.6 の IA5String）。別の文字コードとして読むと、登録した値と見た目だけ同じ文字列ができうる
- `sameBytes()` は、IP アドレスのバイト列と OID を比べる。秘密の値を比べる関数ではないので、時間を一定にはしていない

## registeredSubjectMetadataOf <!-- hono:oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts#registeredSubjectMetadataOf nextjs:app/_oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts#registeredSubjectMetadataOf -->

動的クライアント登録が、`tls_client_auth` のクライアントの主体を検証して登録するために足した。`registerMtlsClientMetadata()`（`[validate-mtls-client-metadata]` のステップ）が呼ぶ。

- 読むのは、登録するクライアントの `token_endpoint_auth_method` が `tls_client_auth` のときだけである。ほかの方式の登録では、主体のメタデータを知らないメタデータと同じに扱い、登録に残さない。前の版の OP が受け付けていた登録を、この変更で拒否しないためである
- 主体がちょうど一つでない登録を拒否する（RFC 8705 §2.1.2 の MUST）。認証できないクライアントが、登録されたままにならない
- `tls_client_auth_subject_dn` を持つ登録は、SAN のメタデータが一緒にあっても拒否する。DN を期待して登録したクライアントが、黙って SAN だけで照合されることを避ける
- `tls_client_auth_san_ip` は、登録のときに `parseIpAddress()` で読めることを確かめる。読めない値は、認証のときにどの証明書とも一致しない
- 値は、前のステップが同じ名前で登録していればその値を、無ければリクエストの値を読む。`tls_client_certificate_bound_access_tokens` の読み方に合わせた
- 理由の文だけを返し、エラーレスポンスは呼び出す側が作る。関数を、レスポンスの形を知らずに試せるようにするためである

## 前からある関数に足した変更

次の関数は、前の変更メモ（`fapi-2-0-settings-and-certificate-bound-tokens.md`、`self-signed-tls-client-auth.md`）に節がある。この変更で足したことを、ここにまとめる。

- `readClientCertificate()`（`features/mtls/certificate.ts`）: 返す値に、証明書の DER（`der`）を足した。SAN を読むために要る。証明書の中身は、これまでどおりこの関数では解析しない。`chainVerified` は、前と同じく常に `false` である
- `authenticateMtlsClient()`（`features/mtls/client-auth.ts`）: クライアントが `tls_client_auth` を登録していれば、`presentsRegisteredSubject()` で主体を確かめるようにした。`tls_client_auth` と `self_signed_tls_client_auth` の両方を登録したクライアントは、先に主体を確かめ、合わなければ登録した証明書と比べる。主体の確認は、鍵を読みに行かない（`jwks_uri` の取得が要らない）ので先に置いた。どちらの方式も登録していないクライアントでは、前と同じく証明書を読まない
- `registerMtlsClientMetadata()`（`features/mtls/steps/validate-mtls-client-metadata.ts`）: `registeredSubjectMetadataOf()` を呼び、主体のメタデータを登録するクライアントに足すようにした。主体を登録できないときは、前からある検査と同じ形の 400 の `invalid_client_metadata` を返す
- `mtls` の機能の登録（`features/mtls/feature.ts`）: Discovery の `token_endpoint_auth_methods_supported` に、`tls_client_auth` を足した。読み取りの関数を書き換えていない OP でも出る。OP は、関数が書き換えられたかどうかを知らないためである
- `mtls` のブロックのステップと、6 つのエンドポイントのパイプライン: ステップの説明と仕様の節（RFC 8705 §2.1）を足しただけで、処理は変えていない
