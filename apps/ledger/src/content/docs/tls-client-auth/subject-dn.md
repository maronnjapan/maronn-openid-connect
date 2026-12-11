---
title: "tls_client_auth のクライアントが、証明書の主体を DN で登録しようとしたとき"
description: PKI の方法で認証するクライアントが、照合する主体を tls_client_auth_subject_dn で登録しようとしたときに、OP が何をするか。
status: implemented
assessment: needs-choice
specs:
  - RFC 8705 §2.1
  - RFC 8705 §2.1.2
tests:
  - 'apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.test.ts › registerMtlsClientMetadata for a client of tls_client_auth › should refuse a registration with tls_client_auth_subject_dn %s, and store nothing'
  - 'apps/hono/src/oidc-provider/features/mtls/subject.test.ts › registeredCertificateSubjectOf › should not read tls_client_auth_subject_dn'
  - 'apps/nextjs/src/app/(dynamic-client-registration)/register/route.test.ts › POST /register of a client of tls_client_auth › should refuse a registration with tls_client_auth_subject_dn'
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A（SAN を先に作り、DN は後に回す） }
---

## したこと

`tls_client_auth` の主体の照合は、SAN の 4 種類（`tls_client_auth_san_dns`、`tls_client_auth_san_uri`、`tls_client_auth_san_ip`、`tls_client_auth_san_email`）を実装しました。主体の DN（`tls_client_auth_subject_dn`）での照合は、後に回しています。

DN の照合を実装するまで、`tls_client_auth_subject_dn` を持つクライアントの登録を拒否します。動的クライアント登録（`POST /register`）は、`token_endpoint_auth_method` が `tls_client_auth` で `tls_client_auth_subject_dn` を持つ登録に、400 の `invalid_client_metadata` を返します。SAN のメタデータが一緒にあっても拒否します。

`token_endpoint_auth_method` が `tls_client_auth` でない登録では、`tls_client_auth_subject_dn` を読みません。知らないメタデータと同じに扱い、登録は受け付けて、この値は残しません。

静的に登録するクライアントには、DN を書く場所がありません（`RegisteredClient` に DN のメンバーを足していません）。認証のときも DN は読みません。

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

## 実装

DN を持つ登録は、動的クライアント登録のブロック `[validate-mtls-client-metadata]` が拒否します。認証の側には、DN を読むコードを置いていません。

- `apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts` の `registeredSubjectMetadataOf()` が、`token_endpoint_auth_method` が `tls_client_auth` の登録で、`tls_client_auth_subject_dn` があれば、SAN のメタデータを数える前に、登録できない理由を返します。ほかの認証方式の登録では、何も読まずに空のメタデータを返します。
- 同じファイルの `registerMtlsClientMetadata()` が、その理由を、400 の `invalid_client_metadata` のレスポンスにします。拒否した登録は保存しません（`apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts`）。
- `apps/hono/src/oidc-provider/features/mtls/subject.ts` の `registeredCertificateSubjectOf()` は、`CERTIFICATE_SUBJECT_METADATA` の 4 種類の SAN だけを読みます。DN の種類はこの一覧に無いので、登録したメタデータに `tls_client_auth_subject_dn` があっても、主体として読みません。
- `apps/hono/src/oidc-provider/features/mtls/config.ts` が `RegisteredClient` に足すメンバーは、SAN の 4 つだけです。DN のメンバーは足していません。
- Next.js は、同じステップを `apps/nextjs/src/app/_oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts` に持ち、`apps/nextjs/src/app/(dynamic-client-registration)/register/route.ts` の同じブロックから呼びます。

## 確かめ方

- 動的クライアント登録へのリクエストで、`tls_client_auth_subject_dn` を持つ登録を、それだけのときも SAN のメタデータと一緒のときも、400 の `invalid_client_metadata` で拒否し、何も保存しないことを確かめました（Hono。Next.js は DN だけの登録）。
- 登録したメタデータに `tls_client_auth_subject_dn` があっても、認証が主体として読まないことを、関数のテストで確かめました。
- OIDF Conformance Suite の FAPI 2.0 のプランは、クライアント認証が MTLS の組み合わせを `self_signed_tls_client_auth` だけでも通せるので、認定に DN の照合は要りません。

## 合意

- 2026-12-10：会話でまとめて「案 A（SAN を先に作り、DN は後に回す）」で合意した。mTLS の実装方針のまとめを示し、この方針をもとに実装したいと言った。まとめには、合意したこととして次が書かれていた。主体の照合は SAN の 4 種類（dns、uri、ip、email）を先に作る。DN は後に回し、それまで DN での登録は拒否する。RFC 8705 が認可サーバーに DN の対応を求めていないことは確認した。

## 経緯

- mTLS（RFC 8705）の実装方針を決めたブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。そのブランチの記録には、次の合意が書かれていた。
  - 2026-12-06：会話で個別に「案 A（SAN を先に作り、DN は後に回す）」で合意した。SAN での照合を先に作り、DN は認定の後に回して、それまで DN での登録は拒否する案に、「DN は仕様上必須でないなら後回しにしてよい」と答えた。RFC 8705 が認可サーバーに DN の対応を求めていないことは、根拠の節に書いた。
- mTLS の実装を始めたブランチで、この記録をいまの台帳の形（対応とケースの二段）へ移した。合意の節には、実装を始めた会話でその人が言ったことを書き直した。
- 同じブランチで実装した。実装のときに、ほかの認証方式の登録では `tls_client_auth_subject_dn` を読まないことを足した。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
