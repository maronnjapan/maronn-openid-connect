---
title: "tls_client_auth のクライアントが、証明書の主体を DN で登録しようとしたとき"
description: PKI の方法で認証するクライアントが、照合する主体を tls_client_auth_subject_dn で登録しようとしたときに、OP が何をするか。
status: agreed
assessment: needs-choice
specs:
  - RFC 8705 §2.1
  - RFC 8705 §2.1.2
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A（SAN を先に作り、DN は後に回す） }
---

## したこと

まだ実装していません。合意した振る舞いを書いています。

`tls_client_auth` の主体の照合は、SAN の 4 種類（`tls_client_auth_san_dns`、`tls_client_auth_san_uri`、`tls_client_auth_san_ip`、`tls_client_auth_san_email`）を先に実装します。主体の DN（`tls_client_auth_subject_dn`）での照合は、後に回します。

DN の照合を実装するまで、`tls_client_auth_subject_dn` を持つクライアントの登録を拒否します。動的クライアント登録（`POST /register`）では、400 の `invalid_client_metadata` を返します。

## 根拠

> The
> client is successfully authenticated if the subject information in
> the certificate matches the single expected subject configured or
> registered for that particular client (note that a predictable
> treatment of DN values, such as the distinguishedNameMatch rule from
> [RFC4517], is needed in comparing the certificate's subject DN to the
> client's registered DN).
>
> — RFC 8705 §2.1

> A client using the
> "tls_client_auth" authentication method MUST use exactly one of the
> below metadata parameters to indicate the certificate subject value
> that the authorization server is to expect when authenticating the
> respective client.
>
> — RFC 8705 §2.1.2

RFC 8705 §2.1.2 の MUST は、クライアントに「五つのうち一つだけを使う」ことを求めるもので、認可サーバーに五つすべての対応を求めてはいません。認可サーバーがどの種類を受け付けるかは書いていないので、選ぶ余地があります。§2.1 は、DN を比べるときに、書き方の違いを吸収する決まった扱い（RFC 4517 の distinguishedNameMatch など）が要るとしています。`tls_client_auth` そのものも、認可サーバーが対応を選ぶ認証方法の一つです。

## 比べた案

- **案 A（推奨）**：SAN の 4 種類を先に作り、DN は後に回す。それまで DN での登録は拒否する。SAN の値は文字列（IP アドレスはバイナリ）の一致で比べられ、DN の書き方の違いを吸収する規則を持たずに済む。DN でしか主体を表せない証明書を使うクライアントは、DN の照合を実装するまで `tls_client_auth` を使えない。登録のときに拒否するので、認証できないクライアントが登録されたままにならない。
- **案 B**：DN も最初から対応し、RFC 4517 の distinguishedNameMatch に沿って比べる。DN で登録するクライアントに応えられる。属性の順序、大文字と小文字、空白、文字列の符号化の違いを吸収する規則を OSS が持つことになる。
- **案 C**：DN も最初から対応し、文字列の完全一致で比べる。実装は小さい。TLS 終端が出す DN の書き方（属性の順序や区切り）が登録と少し違うだけで認証に失敗し、§2.1 が求める「決まった扱い」にならない。

## 確かめ方

- まだ実装していないので、テストはありません。`tls_client_auth` を実装する PR で、`tls_client_auth_subject_dn` を持つ登録を `invalid_client_metadata` で拒否するテストを足します。
- OIDF Conformance Suite の FAPI 2.0 のプランは、クライアント認証が MTLS の組み合わせを `self_signed_tls_client_auth` だけでも通せるので、認定に DN の照合は要りません。

## 合意

- 2026-12-10：会話でまとめて「案 A（SAN を先に作り、DN は後に回す）」で合意した。mTLS の実装方針のまとめを示し、この方針をもとに実装したいと言った。まとめには、合意したこととして次が書かれていた。主体の照合は SAN の 4 種類（dns、uri、ip、email）を先に作る。DN は後に回し、それまで DN での登録は拒否する。RFC 8705 が認可サーバーに DN の対応を求めていないことは確認した。

## 経緯

- mTLS（RFC 8705）の実装方針を決めたブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。そのブランチの記録には、次の合意が書かれていた。
  - 2026-12-06：会話で個別に「案 A（SAN を先に作り、DN は後に回す）」で合意した。SAN での照合を先に作り、DN は認定の後に回して、それまで DN での登録は拒否する案に、「DN は仕様上必須でないなら後回しにしてよい」と答えた。RFC 8705 が認可サーバーに DN の対応を求めていないことは、根拠の節に書いた。
- mTLS の実装を始めたブランチで、この記録をいまの台帳の形（対応とケースの二段）へ移した。合意の節には、実装を始めた会話でその人が言ったことを書き直した。
