---
title: "tls_client_auth のクライアントが、証明書の主体を一つだけ登録していないとき"
description: PKI の方法で認証するクライアントが、照合する主体のメタデータを一つも持たない、または二つ以上持つときに、OP が何をするか。
status: proposed
assessment: spec-defined
specs:
  - RFC 8705 §2.1
  - RFC 8705 §2.1.2
---

## したこと

まだ実装していません。実装する振る舞いを書いています。

`tls_client_auth` のクライアントは、照合する主体のメタデータ（`tls_client_auth_san_dns`、`tls_client_auth_san_uri`、`tls_client_auth_san_ip`、`tls_client_auth_san_email`）を、ちょうど一つ持たなければなりません。

- 動的クライアント登録（`POST /register`）は、`token_endpoint_auth_method` が `tls_client_auth` で、主体のメタデータが一つも無い登録と、二つ以上ある登録を、400 の `invalid_client_metadata` で拒否します。
- 静的に登録したクライアントが、主体を一つも持たない、または二つ以上持つときは、そのクライアントを認証しません。証明書がどの値と一致していても、`invalid_client` で拒否します。

`tls_client_auth_subject_dn` を持つ登録は、数にかかわらず拒否します（[証明書の主体を DN で登録しようとしたとき](../subject-dn/)）。

## 根拠

> Only one subject name value of any type is used for each
> client.
>
> — RFC 8705 §2.1

> A client using the
> "tls_client_auth" authentication method MUST use exactly one of the
> below metadata parameters to indicate the certificate subject value
> that the authorization server is to expect when authenticating the
> respective client.
>
> — RFC 8705 §2.1.2

RFC 8705 は、クライアントごとの主体を一つだけとし、メタデータをちょうど一つ使うことを MUST で定めています。一つも無ければ照合する値が無く、二つ以上あればどれを期待するかが決まらないので、どちらも認証を成功させられません。選ぶ余地はありません。

## 確かめ方

- まだ実装していないので、テストはありません。実装したら、主体のメタデータが無い登録と二つある登録を `invalid_client_metadata` で拒否すること、そのような静的なクライアントを `invalid_client` で拒否することを確かめます。
- OIDF Conformance Suite の FAPI 2.0 のプランは、クライアントを試験者が前もって登録するので、この登録を検査しません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- mTLS の実装を始めたブランチで、この記録を足した。
