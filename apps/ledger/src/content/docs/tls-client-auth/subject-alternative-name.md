---
title: "tls_client_auth のクライアントが証明書を提示したとき"
description: PKI の方法で認証するクライアントについて、提示された証明書の SAN を、登録した主体とどう照合するか。
status: proposed
assessment: spec-defined
specs:
  - RFC 8705 §2
  - RFC 8705 §2.1
  - RFC 8705 §2.1.2
---

## したこと

まだ実装していません。実装する振る舞いを書いています。

`tls_client_auth` を登録したクライアントは、提示された証明書の SAN（subject alternative name）が、登録した主体と同じなら認証します。

- 登録した主体は、`tls_client_auth_san_dns`、`tls_client_auth_san_uri`、`tls_client_auth_san_ip`、`tls_client_auth_san_email` のどれか一つです。
- 証明書の SAN のうち、登録と同じ種類の項目（dNSName、uniformResourceIdentifier、iPAddress、rfc822Name）のどれかが、登録した値と同じなら一致とします。証明書が同じ種類の項目を複数持つときは、どれか一つが同じならよいとします。
- DNS、URI、メールアドレスは、文字列が完全に同じときだけ一致とします。大文字と小文字の違いも、違う値として扱います。
- IP アドレスは、登録した文字列（IPv4 のドット区切り、IPv6 のコロン区切り）をバイト列に直し、証明書の iPAddress のバイト列と比べます。
- 証明書が提示されていない、SAN が登録と一致しない、のどちらかなら、`invalid_client` で拒否します。
- チェーンを検証済みと伝えられなかった証明書は、SAN を比べる前に拒否します（[チェーンを検証済みと伝えられなかったとき](../unverified-chain/)）。

リクエストには `client_id` が要ります。OP は `client_id` でクライアントの登録を引き、証明書をその登録と照合します。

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

## 確かめ方

- まだ実装していないので、テストはありません。実装したら、4 種類の SAN のそれぞれで、登録と同じ値を持つ証明書で認証できること、値が違う証明書、同じ値を別の種類の項目に持つ証明書、証明書なしを `invalid_client` で拒否することを確かめます。IP アドレスは、書き方の違う同じアドレス（IPv6 の省略形）で認証できることも確かめます。
- OIDF Conformance Suite の FAPI 2.0 のプランは、クライアント認証が MTLS の組み合わせを `self_signed_tls_client_auth` だけでも通せるので、認定にこの振る舞いは要りません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- mTLS の実装を始めたブランチで、この記録を足した。
