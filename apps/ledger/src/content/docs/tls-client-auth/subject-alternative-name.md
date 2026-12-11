---
title: "tls_client_auth のクライアントが証明書を提示したとき"
description: PKI の方法で認証するクライアントについて、提示された証明書の SAN を、登録した主体とどう照合するか。
status: implemented
assessment: spec-defined
specs:
  - RFC 8705 §2
  - RFC 8705 §2.1
  - RFC 8705 §2.1.2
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
---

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

> If no certificate is presented, or that which is
> presented doesn't match that which is expected for the given
> "client_id", the authorization server returns a normal OAuth 2.0
> error response per Section 5.2 of [RFC6749] with the "invalid_client"
> error code to indicate failed client authentication.
>
> — RFC 8705 §2

> The
> client is successfully authenticated if the subject information in
> the certificate matches the single expected subject configured or
> registered for that particular client
>
> — RFC 8705 §2.1

> tls_client_auth_san_dns
>    A string containing the value of an expected dNSName SAN entry in
>    the certificate that the OAuth client will use in mutual-TLS
>    authentication.
>
> — RFC 8705 §2.1.2

> Per Section 8 of [RFC5952], the
>    IP address comparison of the value in this parameter and the SAN
>    entry in the certificate is to be done in binary format.
>
> — RFC 8705 §2.1.2

RFC 8705 §2.1 は、証明書の主体が、登録した一つの主体と一致したときに認証が成功すると定めています。§2.1.2 は、SAN のメタデータを「証明書の SAN の項目の値」そのものとして定め、IP アドレスだけはバイナリで比べると定めています。一致しないときのエラーコードは §2 が決めています。DN と違って書き方の違いを吸収する規則は要らず、選ぶ余地はありません。SAN を先に作ることは、[証明書の主体を DN で登録しようとしたとき](../subject-dn/) で合意しています。

## 実装

クライアント認証の前のブロック（トークンエンドポイントでは `[authenticate-mtls-client]`）が、証明書の SAN を登録と照合します。

- `apps/hono/src/oidc-provider/features/mtls/client-auth.ts` の `authenticateMtlsClient()` が、`client_id` でクライアントを引き、登録した方法に `tls_client_auth` があれば、`presentsRegisteredSubject()` を呼びます。一致すれば、方法 `tls_client_auth` の結果を返します。一致しなければ、`self_signed_tls_client_auth` も登録しているクライアントに限り、続けて `presentsRegisteredCertificate()` で登録した証明書と比べます。
- `apps/hono/src/oidc-provider/features/mtls/subject.ts` の `presentsRegisteredSubject()` が、`chainVerified`、登録した主体（`registeredCertificateSubjectOf()`）、証明書の `der` の順に確かめ、`readSubjectAlternativeNames()` の返す SAN を `matchesRegisteredSubject()` に渡します。
- 同じファイルの `matchesRegisteredSubject()` が、登録と同じ種類の項目だけを比べます。DNS、URI、メールアドレスは文字列が完全に同じかを、IP アドレスは `parseIpAddress()` で直したバイト列と証明書のバイト列が同じか（`sameBytes()`）を比べます（`apps/hono/src/oidc-provider/features/mtls/subject.ts`）。
- 同じファイルの `parseIpAddress()` が、IPv4 のドット区切りと IPv6 のコロン区切り（`::` の省略と、末尾を IPv4 の形で書く書き方を含む）を、4 バイトか 16 バイトに直します（`apps/hono/src/oidc-provider/features/mtls/subject.ts`）。
- `apps/hono/src/oidc-provider/features/mtls/x509.ts` の `readSubjectAlternativeNames()` が、証明書の DER から、SAN の拡張の dNSName、uniformResourceIdentifier、iPAddress、rfc822Name を読みます。DER として辿れない証明書、SAN の拡張が無い証明書、二つ持つ証明書には、どの種類も空の値を返します。ASCII でない項目と、4 バイトでも 16 バイトでもない iPAddress は読み飛ばします。
- `apps/hono/src/oidc-provider/features/mtls/certificate.ts` の `readClientCertificate()` が、証明書の DER を `der` に入れて渡します。
- 一致しなかったリクエストは、ブロックが結果を返さないので、`packages/core/src/client-auth.ts` の `validateClientAuthMethod()` が `invalid_client` で拒否します。
- Next.js は、同じ関数を `apps/nextjs/src/app/_oidc-provider/features/mtls/subject.ts` と `apps/nextjs/src/app/_oidc-provider/features/mtls/x509.ts` に持ちます。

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
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
