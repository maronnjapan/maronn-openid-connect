---
title: "tls_client_auth のクライアントが、証明書の主体を DN で登録しようとしたとき"
description: PKI の方法で認証するクライアントが、照合する主体を tls_client_auth_subject_dn で登録しようとしたときに、OP が何をするか。
status: implemented
assessment: needs-choice
specs:
  - RFC 8705 §2.1
  - RFC 8705 §2.1.2
focus: [register, refuse]
tests:
  - 'apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.test.ts › registerMtlsClientMetadata for a client of tls_client_auth › should refuse a registration with tls_client_auth_subject_dn %s, and store nothing'
  - 'apps/hono/src/oidc-provider/features/mtls/subject.test.ts › registeredCertificateSubjectOf › should not read tls_client_auth_subject_dn'
  - 'apps/nextjs/src/app/(dynamic-client-registration)/register/route.test.ts › POST /register of a client of tls_client_auth › should refuse a registration with tls_client_auth_subject_dn'
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A（SAN を先に作り、DN は後に回す） }
prs: [305]
---

## このページを読む目的

`tls_client_auth` の主体を DN で登録しようとしたクライアントを、OP がどう扱うかを決めたページです。
[親の方針](../) の動的クライアント登録のステップは、`tls_client_auth_subject_dn` を持つ登録を拒否します。
主体の照合は SAN の 4 種類だけを実装し、DN の照合は後に回しました。
なぜそうしたのかを、条文と、比べた案で示します。

## 判断してほしいこと

このケースは、実装の前に「案 A（SAN を先に作り、DN は後に回す）」で合意しています。
読み返して、次の点が合意したときの理解と合っているかを確かめてください。

- 主体の照合は、SAN の 4 種類（dns、uri、ip、email）を先に作る。
- DN の照合は後に回し、それまで、DN での登録は拒否する。
- RFC 8705 は、認可サーバーに DN の対応を求めていない。

次の点は、実装のときに足したもので、下の「合意」の節には書かれていません。
これでよいかも見てください。

- `token_endpoint_auth_method` が `tls_client_auth` でない登録では、`tls_client_auth_subject_dn` を読まない。登録は受け付けて、この値は残さない。

## いま見ているところ

図の最初の分かれ道「登録する主体は、SAN の 4 種類のどれか一つか」と「登録を拒否する」です。
この検討は、親の方針の `registeredSubjectMetadataOf()` の最初の検査から出てきました。
この関数は、`tls_client_auth` の登録に `tls_client_auth_subject_dn` があれば、SAN のメタデータを数える前に、登録できない理由を返します。
ステップは、その理由を、400 の `invalid_client_metadata` のレスポンスにします。
認証の側には、DN を読むコードがありません。
親の方針が `RegisteredClient` に足したメンバーは、SAN の 4 つだけです。
照合が読む主体の種類の表（`CERTIFICATE_SUBJECT_METADATA`）にも、DN はありません。
DN に対応するかどうかで、DN でしか主体を表せない証明書を使うクライアントが、`tls_client_auth` を使えるかどうかが変わるので、ケースにしました。

## したこと

`tls_client_auth` の主体の照合は、SAN の 4 種類（`tls_client_auth_san_dns`、`tls_client_auth_san_uri`、`tls_client_auth_san_ip`、`tls_client_auth_san_email`）を実装しました。主体の DN（`tls_client_auth_subject_dn`）での照合は、後に回しています。

DN の照合を実装するまで、`tls_client_auth_subject_dn` を持つクライアントの登録を拒否します。動的クライアント登録（`POST /register`）は、`token_endpoint_auth_method` が `tls_client_auth` で `tls_client_auth_subject_dn` を持つ登録に、400 の `invalid_client_metadata` を返します。SAN のメタデータが一緒にあっても拒否します。

`token_endpoint_auth_method` が `tls_client_auth` でない登録では、`tls_client_auth_subject_dn` を読みません。知らないメタデータと同じに扱い、登録は受け付けて、この値は残しません。

静的に登録するクライアントには、DN を書く場所がありません（`RegisteredClient` に DN のメンバーを足していません）。認証のときも DN は読みません。

## 根拠

実装しているのは、`tls_client_auth` の主体の登録のうち、DN での登録を拒否する検査です。
これを決めるには、仕様で 2 つのことを確かめる必要がありました。
DN を比べるには何が要るのか、認可サーバーは主体のどの種類にも対応しなければならないのか、の 2 つです。

**なぜこの条文を引くか**：まず、DN で登録した主体を比べるときに、何が要るのかを確かめます。
PKI の方法の成功の条件を定める §2.1 が、DN の比べ方に触れています。

> The
> client is successfully authenticated if the subject information in
> the certificate matches the single expected subject configured or
> registered for that particular client (note that a predictable
> treatment of DN values, such as the distinguishedNameMatch rule from
> [RFC4517], is needed in comparing the certificate's subject DN to the
> client's registered DN).
>
> — RFC 8705 §2.1

**この条文から決まること**：認証が成功するのは、証明書の主体の情報が、登録した一つの主体と一致したときです。
DN を比べるときには、書き方の違いを吸収する決まった扱い（RFC 4517 の distinguishedNameMatch など）が要ります。

**なぜこの条文を引くか**：次に、認可サーバーが、主体のどの種類にも対応しなければならないのかを確かめます。
主体のメタデータと、その使い方を定めるのは §2.1.2 です。

> A client using the
> "tls_client_auth" authentication method MUST use exactly one of the
> below metadata parameters to indicate the certificate subject value
> that the authorization server is to expect when authenticating the
> respective client.
>
> — RFC 8705 §2.1.2

**この条文から決まること**：この MUST は、クライアントに、五つのメタデータのうち一つだけを使うことを求めるものです。
認可サーバーに、五つすべての対応を求めてはいません。
認可サーバーがどの種類を受け付けるかは、書かれていません。

2 つを合わせて読みます。
§2.1.2 は、認可サーバーがどの種類の主体を受け付けるかを書いていないので、選ぶ余地があります。
§2.1 は、DN を比べるときに、書き方の違いを吸収する決まった扱いが要るとしています。
`tls_client_auth` そのものも、認可サーバーが対応を選ぶ認証方法の一つです。

## 比べた案

- **案 A（推奨）**：SAN の 4 種類を先に作り、DN は後に回す。それまで DN での登録は拒否する。SAN の値は文字列（IP アドレスはバイナリ）の一致で比べられ、DN の書き方の違いを吸収する規則を持たずに済む。DN でしか主体を表せない証明書を使うクライアントは、DN の照合を実装するまで `tls_client_auth` を使えない。登録のときに拒否するので、認証できないクライアントが登録されたままにならない。
- **案 B**：DN も最初から対応し、RFC 4517 の distinguishedNameMatch に沿って比べる。DN で登録するクライアントに応えられる。属性の順序、大文字と小文字、空白、文字列の符号化の違いを吸収する規則を OSS が持つことになる。
- **案 C**：DN も最初から対応し、文字列の完全一致で比べる。実装は小さい。TLS 終端が出す DN の書き方（属性の順序や区切り）が登録と少し違うだけで認証に失敗し、§2.1 が求める「決まった扱い」にならない。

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
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、この記録を実装方針「主体のメタデータを登録する」の下へ移し、読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、比べた案、合意は変えていない。
