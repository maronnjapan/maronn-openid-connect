---
title: "tls_client_auth のクライアントが、証明書の主体を一つだけ登録していないとき"
description: PKI の方法で認証するクライアントが、照合する主体のメタデータを一つも持たない、または二つ以上持つときに、OP が何をするか。
status: implemented
assessment: spec-defined
specs:
  - RFC 8705 §2.1
  - RFC 8705 §2.1.2
focus: [register, refuse, rejected]
tests:
  - 'apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.test.ts › registerMtlsClientMetadata for a client of tls_client_auth › should refuse a registration with %s with an uncacheable 400 invalid_client_metadata, and store nothing'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.test.ts › registerMtlsClientMetadata for a client of tls_client_auth › should refuse a subject that is %s'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.test.ts › registerMtlsClientMetadata for a client of tls_client_auth › should register a client of another method that sends the subject metadata, without keeping them'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.test.ts › registeredSubjectMetadataOf › should give the reason when a client of tls_client_auth names no subject'
  - 'apps/hono/src/oidc-provider/features/mtls/subject.test.ts › registeredCertificateSubjectOf › should return no subject for a client that registered none'
  - 'apps/hono/src/oidc-provider/features/mtls/subject.test.ts › registeredCertificateSubjectOf › should return no subject for a client that registered two kinds'
  - 'apps/hono/src/oidc-provider/features/mtls/subject.test.ts › registeredCertificateSubjectOf › should return no subject for a client with one kind as a member and another in its registered metadata'
  - 'apps/hono/src/oidc-provider/features/mtls/subject.test.ts › presentsRegisteredSubject › should return false for a client that registered no subject'
  - 'apps/hono/src/oidc-provider/features/mtls/subject.test.ts › presentsRegisteredSubject › should return false for a client that registered two subjects, although the certificate has both'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-client.test.ts › POST /token with tls_client_auth › should answer invalid_client to a client %s'
  - 'apps/nextjs/src/app/(dynamic-client-registration)/register/route.test.ts › POST /register of a client of tls_client_auth › should refuse a registration with %s'
prs: [305]
---

## このページを読む目的

`tls_client_auth` のクライアントが、主体をちょうど一つ登録していないときに、OP が何をするかを決めたページです。
[親の方針](../) の動的クライアント登録のステップは、主体のメタデータが一つも無い登録と、二つ以上ある登録を拒否します。
設定やデータベースに登録したクライアントは、登録のときには検査されず、認証のときに通りません。
その扱いが、RFC 8705 の条文からどう決まるかを示します。

## 判断してほしいこと

このケースは、仕様が決めていて選ぶ余地が無いと見立て、合意を待たずに実装しました。
人の確認はまだです。
条文の読み方と実装が合っているかを、次の点で確かめてください。

- RFC 8705 §2.1.2 の「ちょうど一つを使わなければならない」から、動的クライアント登録が、主体のメタデータが一つも無い登録と二つ以上ある登録を、400 の `invalid_client_metadata` で拒否すること。
- 設定やデータベースに登録したクライアントが、主体をちょうど一つ持たないときは、登録のときではなく、認証のときに `invalid_client`（401）で拒否すること。

次の点は、実装のときに足したものです。
これでよいかも見てください。

- 主体の値が空でない文字列でない登録と、`tls_client_auth_san_ip` が IP アドレスとして読めない登録も、400 の `invalid_client_metadata` で拒否する。
- `token_endpoint_auth_method` が `tls_client_auth` でない登録では、主体のメタデータを読まず、登録に残さない。

## いま見ているところ

図の最初の分かれ道「登録する主体は、SAN の 4 種類のどれか一つか」と「登録を拒否する」、それに、認証の流れの終わりの「結果を渡さない」です。
この検討は、親の方針の `registeredSubjectMetadataOf()` から出てきました。
この関数は、`tls_client_auth` の登録の 4 つのメタデータを一つずつ検証し、検証を通った値がちょうど一つでなければ、登録できない理由を返します。
ステップは、その理由を、400 の `invalid_client_metadata` のレスポンスにします。
設定やデータベースに登録したクライアントは、このステップを通りません。
そのクライアントの主体は、認証のときに `registeredCertificateSubjectOf()` が読みます。
この関数は、値を持つ種類がちょうど一つでなければ主体を返さないので、照合の結果が無いまま、図の「結果を渡さない」へ進みます。
コードは、方針 [チェーンの検証の結果と SAN を、登録した主体と照合する](../../match-subject/) が示しています。

## したこと

`tls_client_auth` のクライアントは、照合する主体のメタデータ（`tls_client_auth_san_dns`、`tls_client_auth_san_uri`、`tls_client_auth_san_ip`、`tls_client_auth_san_email`）を、ちょうど一つ持たなければなりません。

- 動的クライアント登録（`POST /register`）は、`token_endpoint_auth_method` が `tls_client_auth` で、主体のメタデータが一つも無い登録と、二つ以上ある登録を、400 の `invalid_client_metadata` で拒否します。
- 同じ登録で、主体の値が空でない文字列でないとき、`tls_client_auth_san_ip` が IPv4 か IPv6 のアドレスとして読めないときも、400 の `invalid_client_metadata` で拒否します。照合できない値のクライアントが、登録されたままにならないようにするためです。
- 静的に登録したクライアントが、主体を一つも持たない、または二つ以上持つときは、そのクライアントを認証しません。証明書がどの値と一致していても、`invalid_client`（401）で拒否します。主体の値が空でない文字列でないときも、主体を持たないものとして扱います。
- `token_endpoint_auth_method` が `tls_client_auth` でない登録では、主体のメタデータを読みません。知らないメタデータと同じに扱い、登録に残しません。

`tls_client_auth_subject_dn` を持つ登録は、数にかかわらず拒否します（[証明書の主体を DN で登録しようとしたとき](../subject-dn/)）。

## 根拠

実装しているのは、`tls_client_auth` のクライアントの主体が、ちょうど一つであることを確かめる検査です。
検査は、動的クライアント登録のときと、認証のときの 2 か所にあります。
これを決めるには、仕様で 2 つのことを確かめる必要がありました。
一つのクライアントに使う主体はいくつなのか、クライアントは主体をどう登録するのか、の 2 つです。

**なぜこの条文を引くか**：まず、一つのクライアントの認証に使う主体が、いくつなのかを確かめます。
PKI の方法を定める §2.1 が、これを書いています。

> Only one subject name value of any type is used for each
> client.
>
> — RFC 8705 §2.1

**この条文から決まること**：クライアントごとに使う主体の値は、種類を問わず、一つだけです。
二つ以上の主体を登録して、そのどれかと一致すればよい、という照合はしません。

**なぜこの条文を引くか**：次に、クライアントが主体をどう登録するのかを確かめます。
主体のメタデータと、その使い方を定めるのは §2.1.2 です。

> A client using the
> "tls_client_auth" authentication method MUST use exactly one of the
> below metadata parameters to indicate the certificate subject value
> that the authorization server is to expect when authenticating the
> respective client.
>
> — RFC 8705 §2.1.2

**この条文から決まること**：`tls_client_auth` のクライアントは、主体のメタデータのうち、ちょうど一つを使わなければなりません（MUST）。
そのメタデータが、認可サーバーが証明書に期待する主体の値を表します。

2 つを合わせて読みます。
RFC 8705 は、クライアントごとの主体を一つだけとし、メタデータをちょうど一つ使うことを MUST で定めています。
一つも無ければ照合する値が無く、二つ以上あればどれを期待するかが決まらないので、どちらも認証を成功させられません。
選ぶ余地はありません。

## 確かめ方

- 動的クライアント登録へのリクエストで、主体のメタデータが無い登録、二つある登録、四つある登録を 400 の `invalid_client_metadata` で拒否し、何も保存しないことを確かめました（Hono と Next.js）。値が文字列でない登録と、IP アドレスとして読めない登録も確かめました（Hono）。
- 静的に登録したクライアントは、主体が無いものと二つあるものを、トークンエンドポイントが 401 の `invalid_client` で拒否することを確かめました（Hono）。
- OIDF Conformance Suite の FAPI 2.0 のプランは、クライアントを試験者が前もって登録するので、この登録を検査しません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- mTLS の実装を始めたブランチで、この記録を足した。
- 同じブランチで実装した。実装のときに、値の形（空でない文字列、IP アドレスとして読めること）の検査と、ほかの認証方式の登録では主体のメタデータを読まないことを足した。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、この記録を実装方針「主体のメタデータを登録する」の下へ移し、読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、合意は変えていない。
