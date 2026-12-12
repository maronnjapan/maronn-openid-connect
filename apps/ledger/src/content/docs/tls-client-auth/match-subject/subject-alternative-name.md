---
title: "tls_client_auth のクライアントが証明書を提示したとき"
description: PKI の方法で認証するクライアントについて、提示された証明書の SAN を、登録した主体とどう照合するか。
status: implemented
assessment: spec-defined
specs:
  - RFC 8705 §2
  - RFC 8705 §2.1
  - RFC 8705 §2.1.2
  - RFC 5280 §4.2
focus: [names, match, authenticated, rejected]
tests:
  - 'apps/hono/src/oidc-provider/features/mtls/client-auth.test.ts › authenticateMtlsClient of a client registered with tls_client_auth › should authenticate a client whose %s is a name of the validated certificate'
  - 'apps/hono/src/oidc-provider/features/mtls/client-auth.test.ts › authenticateMtlsClient of a client registered with tls_client_auth › should give no authentication for a validated certificate when the client registered %s'
  - 'apps/hono/src/oidc-provider/features/mtls/client-auth.test.ts › authenticateMtlsClient of a client registered with tls_client_auth › should give no authentication for a request without a client certificate'
  - 'apps/hono/src/oidc-provider/features/mtls/client-auth.test.ts › authenticateMtlsClient of a client registered with tls_client_auth › should give no authentication for a client that has a subject and did not register tls_client_auth'
  - 'apps/hono/src/oidc-provider/features/mtls/client-auth.test.ts › authenticateMtlsClient of a client registered with tls_client_auth › registered next to self_signed_tls_client_auth › should authenticate with tls_client_auth for a validated certificate with the registered subject'
  - 'apps/hono/src/oidc-provider/features/mtls/client-auth.test.ts › authenticateMtlsClient of a client registered with tls_client_auth › registered next to self_signed_tls_client_auth › should authenticate with self_signed_tls_client_auth for the registered certificate, whose subject is another'
  - 'apps/hono/src/oidc-provider/features/mtls/subject.test.ts › matchesRegisteredSubject › should match a subject that is %s of the certificate'
  - 'apps/hono/src/oidc-provider/features/mtls/subject.test.ts › matchesRegisteredSubject › should match the IPv6 address written as %s'
  - 'apps/hono/src/oidc-provider/features/mtls/subject.test.ts › matchesRegisteredSubject › should not match %s'
  - 'apps/hono/src/oidc-provider/features/mtls/subject.test.ts › matchesRegisteredSubject › should not match %s registered with the value of an entry of another kind'
  - 'apps/hono/src/oidc-provider/features/mtls/subject.test.ts › registeredCertificateSubjectOf › should return the subject a client registered as %s'
  - 'apps/hono/src/oidc-provider/features/mtls/subject.test.ts › registeredCertificateSubjectOf › should return the subject a dynamically registered client has as %s in its registered metadata'
  - 'apps/hono/src/oidc-provider/features/mtls/subject.test.ts › presentsRegisteredSubject › should return false when the reader of the certificate does not hand its DER over'
  - 'apps/hono/src/oidc-provider/features/mtls/x509.test.ts › readSubjectAlternativeNames › should read the four kinds of name of a certificate'
  - 'apps/hono/src/oidc-provider/features/mtls/x509.test.ts › readSubjectAlternativeNames › should read the names of a critical subjectAltName extension'
  - 'apps/hono/src/oidc-provider/features/mtls/x509.test.ts › readSubjectAlternativeNames › should give no names for a certificate with two subjectAltName extensions'
  - 'apps/hono/src/oidc-provider/features/mtls/x509.test.ts › readSubjectAlternativeNames › should give no names for %s'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-client.test.ts › POST /token with tls_client_auth › should exchange the code of a client whose registered subject is a name of the validated certificate'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-client.test.ts › POST /token with tls_client_auth › should answer invalid_client to a client %s'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-client.test.ts › POST /token with tls_client_auth › should bind the token to the certificate of a client registered for certificate-bound access tokens'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-pushing-client.test.ts › POST /par with tls_client_auth › should accept the pushed request of a client whose registered subject is a name of the validated certificate'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.test.ts › registerMtlsClientMetadata for a client of tls_client_auth › should register the subject %s %s, keep it with the stored client and return it, without a client_secret'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.test.ts › registerMtlsClientMetadata for a client of tls_client_auth › should let the registered client authenticate with a validated certificate that has the subject'
  - 'apps/hono/src/oidc-provider/features/mtls/feature.test.ts › mtls › should advertise tls_client_auth as a client authentication method of the token endpoint'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token of a client registered for tls_client_auth › should exchange the code of a client whose registered subject is a name of the validated certificate, without binding the token'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token of a client registered for tls_client_auth › should answer 401 invalid_client to a client %s'
prs: [305]
---

## このページを読む目的

提示された証明書の SAN を、登録した主体とどう比べて「同じ」とするかを決めたページです。
[親の方針](../) の照合の関数は、登録と同じ種類の項目だけを、文字列の完全な一致で比べます。
IP アドレスだけは、バイト列の一致で比べます。
その比べ方が、RFC 8705 の条文からどう決まるかを示します。
SAN を読めない証明書の扱いも、このページに記録しています。

## 判断してほしいこと

このケースは、仕様が決めていて選ぶ余地が無いと見立て、合意を待たずに実装しました。
人の確認はまだです。
条文の読み方と実装が合っているかを、次の点で確かめてください。

- RFC 8705 §2.1.2 の「証明書の SAN の項目の値」を、文字列が完全に同じとき、と読んだこと。大文字と小文字の違いも違う値として扱い、ワイルドカードは展開しない。
- IP アドレスだけを、§2.1.2 に従って、バイト列で比べること。
- 証明書が無いときと、SAN が登録と一致しないときに、§2 に従って `invalid_client`（401）を返すこと。

次の点は、実装のときに足したものです。
これでよいかも見てください。

- SAN は、OP が証明書の DER から読む。DER として読めない証明書、SAN の拡張を持たない証明書、二つ持つ証明書は、SAN を持たないものとして扱い、認証しない。
- 同じ文字列が別の種類の項目にあっても、一致としない。
- `tls_client_auth` と `self_signed_tls_client_auth` の両方を登録したクライアントは、先に SAN を比べ、一致しなければ登録した証明書と比べる。

## いま見ているところ

図の「証明書の DER から SAN を読む」と「SAN に、登録した主体と同じ項目があるか」、その先の「tls_client_auth で認証した結果を、クライアント認証のステップへ渡す」と「結果を渡さない」です。
この検討は、親の方針の `matchesRegisteredSubject()` から出てきました。
この関数は、登録した主体の種類と同じ種類の SAN の項目だけを取り出します。
DNS 名、URI、メールアドレスは、登録した値と完全に同じ文字列があるかを見ます。
IP アドレスは、バイト列が同じものがあるかを見ます。
比べる SAN は、証明書の DER から `readSubjectAlternativeNames()` が読んだものです。
この関数は、読めない証明書には、どの種類も空の値を返します。
コードは、方針 [証明書の値に DER を足し、SAN を読む](../../read-subject-alternative-names/) が示しています。
同じ項目が無かったリクエストは、照合の結果が無いまま、後のクライアント認証のステップへ進み、ほかの方法で認証できなければ `invalid_client` で拒否されます。

## したこと

`tls_client_auth` を登録したクライアントは、提示された証明書の SAN（subject alternative name）が、登録した主体と同じなら認証します。

- 登録した主体は、`tls_client_auth_san_dns`、`tls_client_auth_san_uri`、`tls_client_auth_san_ip`、`tls_client_auth_san_email` のどれか一つです。静的に登録したクライアントでは、`RegisteredClient` の `tlsClientAuthSanDns`、`tlsClientAuthSanUri`、`tlsClientAuthSanIp`、`tlsClientAuthSanEmail` です。
- 証明書の SAN のうち、登録と同じ種類の項目（dNSName、uniformResourceIdentifier、iPAddress、rfc822Name）のどれかが、登録した値と同じなら一致とします。証明書が同じ種類の項目を複数持つときは、どれか一つが同じならよいとします。
- DNS、URI、メールアドレスは、文字列が完全に同じときだけ一致とします。大文字と小文字の違いも、違う値として扱います。ワイルドカード（`*.example.com`）も展開しません。
- 同じ文字列が別の種類の項目にあっても、一致としません。`tls_client_auth_san_dns` は dNSName とだけ比べます。
- IP アドレスは、登録した文字列（IPv4 のドット区切り、IPv6 のコロン区切り）をバイト列に直し、証明書の iPAddress のバイト列と比べます。IPv6 の省略の仕方や大文字と小文字が違っても、同じアドレスなら一致とします。IPv4 のアドレスと、それを IPv6 に写したアドレス（`::ffff:192.0.2.10`）は、バイト列が違うので一致としません。
- 証明書が提示されていない、SAN が登録と一致しない、のどちらかなら、`invalid_client`（401）で拒否します。
- チェーンを検証済みと伝えられなかった証明書は、SAN を比べる前に拒否します（[チェーンを検証済みと伝えられなかったとき](../unverified-chain/)）。
- クライアントが `tls_client_auth` と `self_signed_tls_client_auth` の両方を登録しているときは、先に SAN を比べ、一致しなければ登録した証明書と比べます。どちらかに通れば認証します。

リクエストには `client_id` が要ります。OP は `client_id` でクライアントの登録を引き、証明書をその登録と照合します。

SAN は、証明書の DER から OP が読みます（`features/mtls/x509.ts`）。証明書の値を OP に渡す関数（`readClientCertificate()`）が、DER を `der` に入れて渡します。次の証明書は、SAN を持たないものとして扱うので、認証できません。

- DER として読めない証明書、`der` が渡されなかった証明書
- SAN の拡張（OID 2.5.29.17）を持たない証明書
- SAN の拡張を二つ持つ証明書（RFC 5280 §4.2 は、同じ拡張を二つ持つことを禁じています）

SAN の項目のうち、ASCII でない文字を含むものと、4 バイトでも 16 バイトでもない iPAddress は、読み飛ばします。証明書のほかの部分は読まず、署名も検証しません。

## 根拠

実装しているのは、`tls_client_auth` のクライアントが提示した証明書の SAN を、登録した主体と比べる照合です。
これを決めるには、仕様で 4 つのことを確かめる必要がありました。
一致しないときに何を返すのか、何が一致すれば認証が成功するのか、登録した値を証明書の何と比べるのか、IP アドレスをどう比べるのか、の 4 つです。

**なぜこの条文を引くか**：まず、証明書が無いときと、一致しないときに、何を返すのかを確かめます。
証明書でのクライアント認証に共通の扱いを定めるのは §2 です。

> If no certificate is presented, or that which is
> presented doesn't match that which is expected for the given
> "client_id", the authorization server returns a normal OAuth 2.0
> error response per Section 5.2 of [RFC6749] with the "invalid_client"
> error code to indicate failed client authentication.
>
> — RFC 8705 §2

**この条文から決まること**：証明書が提示されないときと、提示された証明書がその `client_id` に期待するものと一致しないときは、`invalid_client` のエラーを返します。
エラーコードに、選ぶ余地はありません。

**なぜこの条文を引くか**：次に、何が一致すれば認証が成功するのかを確かめます。
PKI の方法の成功の条件を定めるのは §2.1 です。

> The
> client is successfully authenticated if the subject information in
> the certificate matches the single expected subject configured or
> registered for that particular client (note that a predictable
> treatment of DN values, such as the distinguishedNameMatch rule from
> [RFC4517], is needed in comparing the certificate's subject DN to the
> client's registered DN).
>
> — RFC 8705 §2.1

**この条文から決まること**：証明書の主体の情報が、そのクライアントに登録した一つの主体と一致したときに、認証が成功します。
括弧の中は、DN を比べるときの注意です。この対応は DN を扱いません。
主体を何で表し、証明書の何と比べるかは、次の §2.1.2 が定めます。

**なぜこの条文を引くか**：登録した値を、証明書の何と比べるのかを確かめます。
主体のメタデータを定めるのは §2.1.2 です。
URI とメールアドレスのメタデータも、同じ形（証明書の、その種類の SAN の項目の値を入れた文字列）で定義されているので、DNS 名のものを引きます。

> tls_client_auth_san_dns
>    A string containing the value of an expected dNSName SAN entry in
>    the certificate that the OAuth client will use in mutual-TLS
>    authentication.
>
> — RFC 8705 §2.1.2

**この条文から決まること**：登録する値は、証明書の dNSName の SAN の項目の「値」そのものです。
比べる相手は、証明書の、同じ種類の項目です。
DN と違って、書き方の違いを吸収する規則は要りません。

**なぜこの条文を引くか**：最後に、IP アドレスの比べ方を確かめます。
IP アドレスだけは、§2.1.2 が比べ方を別に定めています。

> Per Section 8 of [RFC5952], the
>    IP address comparison of the value in this parameter and the SAN
>    entry in the certificate is to be done in binary format.
>
> — RFC 8705 §2.1.2

**この条文から決まること**：IP アドレスは、登録した値と、証明書の SAN の項目を、バイナリの形で比べます。
文字列のままでは比べません。

4 つを合わせて読みます。
RFC 8705 §2.1 は、証明書の主体が、登録した一つの主体と一致したときに認証が成功すると定めています。
§2.1.2 は、SAN のメタデータを「証明書の SAN の項目の値」そのものとして定め、IP アドレスだけはバイナリで比べると定めています。
一致しないときのエラーコードは、§2 が決めています。
DN と違って書き方の違いを吸収する規則は要らず、選ぶ余地はありません。
SAN の照合を先に作ることは、別のケース [証明書の主体を DN で登録しようとしたとき](../../subject-metadata/subject-dn/) で合意しています。

「したこと」は、このほかに証明書の拡張の条文に触れています。

**なぜこの条文を引くか**：「したこと」に、SAN の拡張を二つ持つ証明書を、SAN を持たないものとして扱う、と書きました。
証明書の拡張を定める RFC 5280 §4.2 に、同じ拡張の数の定めがあります。

> A certificate MUST NOT include more
> than one instance of a particular extension.
>
> — RFC 5280 §4.2

**この条文から決まること**：証明書は、同じ拡張を二つ以上持ってはなりません。
SAN の拡張を二つ持つ証明書は、この定めに反しています。
そのような証明書を受け取った側がどうするかは、この条文に書かれていません。
OP は、どちらの拡張を読むかで結果が変わらないように、その証明書を認証に使いません。

## 確かめ方

- 関数のテスト（Hono）で、4 種類の SAN のそれぞれで、登録と同じ値を持つ証明書で認証できること、値が違う証明書、同じ値を別の種類の項目に持つ証明書、証明書なしで認証できないことを確かめました。IP アドレスは、書き方の違う同じアドレス（IPv6 の省略形、大文字）で一致することも確かめました。
- SAN の読み取りは、openssl で作った証明書（4 種類の SAN を持つもの）と、RFC 9440 の例の証明書（SAN の拡張が critical のもの）で確かめました。壊れた DER と、SAN の拡張を二つ持つ証明書は、テストの中で組み立てたバイト列で確かめました。
- トークンエンドポイントと PAR のエンドポイントへのリクエストで、認証に成功すること、失敗が 401 の `invalid_client` になることを確かめました（Hono）。Next.js は、トークンのルートのテストで確かめました。ほかの 4 つのエンドポイント（イントロスペクション、リボケーション、デバイス認可、CIBA）は、同じ関数（`authenticateMtlsClient()`）を呼びますが、`tls_client_auth` のリクエストでのテストは足していません。
- テストでは、チェーンを検証する TLS 終端の代わりに、`readClientCertificate()` を「どの証明書も検証済み」と返す関数に差し替えています。本物の TLS 終端と認証局を使った確認はしていません。
- OIDF Conformance Suite の FAPI 2.0 のプランは、クライアント認証が MTLS の組み合わせを `self_signed_tls_client_auth` だけでも通せるので、認定にこの振る舞いは要りません。Suite では実行していません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- mTLS の実装を始めたブランチで、この記録を足した。
- 同じブランチで実装した。実装のときに、次を足した。SAN は OP が証明書の DER から読むこと、読めない証明書と SAN の拡張を二つ持つ証明書の扱い、別の種類の項目とは比べないこと、`self_signed_tls_client_auth` と両方を登録したクライアントの扱い。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、この記録を実装方針「チェーンの検証の結果と SAN を、登録した主体と照合する」の下へ移し、読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、合意は変えていない。
- 根拠に原文を示すようにした PR #307 が main に入ったので、PR #305 で、「したこと」が触れていた RFC 5280 §4.2 の原文を、根拠に引いた。仕様の写しに RFC 5280 を足した。文の途中で切っていた RFC 8705 §2.1 の引用を、文の終わりまで引いた。振る舞いは変えていない。
