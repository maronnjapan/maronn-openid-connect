---
title: "tls_client_auth のクライアントが、証明書の主体を一つだけ登録していないとき"
description: PKI の方法で認証するクライアントが、照合する主体のメタデータを一つも持たない、または二つ以上持つときに、OP が何をするか。
status: implemented
assessment: spec-defined
specs:
  - RFC 8705 §2.1
  - RFC 8705 §2.1.2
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
---

## したこと

`tls_client_auth` のクライアントは、照合する主体のメタデータ（`tls_client_auth_san_dns`、`tls_client_auth_san_uri`、`tls_client_auth_san_ip`、`tls_client_auth_san_email`）を、ちょうど一つ持たなければなりません。

- 動的クライアント登録（`POST /register`）は、`token_endpoint_auth_method` が `tls_client_auth` で、主体のメタデータが一つも無い登録と、二つ以上ある登録を、400 の `invalid_client_metadata` で拒否します。
- 同じ登録で、主体の値が空でない文字列でないとき、`tls_client_auth_san_ip` が IPv4 か IPv6 のアドレスとして読めないときも、400 の `invalid_client_metadata` で拒否します。照合できない値のクライアントが、登録されたままにならないようにするためです。
- 静的に登録したクライアントが、主体を一つも持たない、または二つ以上持つときは、そのクライアントを認証しません。証明書がどの値と一致していても、`invalid_client`（401）で拒否します。主体の値が空でない文字列でないときも、主体を持たないものとして扱います。
- `token_endpoint_auth_method` が `tls_client_auth` でない登録では、主体のメタデータを読みません。知らないメタデータと同じに扱い、登録に残しません。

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

## 実装

登録のときは動的クライアント登録のブロック `[validate-mtls-client-metadata]` が、認証のときは主体を読む関数が、主体がちょうど一つであることを確かめます。

- `apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts` の `registeredSubjectMetadataOf()` が、`token_endpoint_auth_method` が `tls_client_auth` の登録で、4 つのメタデータの値を検証します。空でない文字列でない値と、`parseIpAddress()` が読めない `tls_client_auth_san_ip` には、登録できない理由を返します。検証を通った値が一つも無いとき、二つ以上あるときも、理由を返します。ちょうど一つなら、その値を登録するメタデータとして返します。
- 同じファイルの `registerMtlsClientMetadata()` が、理由があれば 400 の `invalid_client_metadata` のレスポンスにし、無ければ主体のメタデータを `client.metadata` に同じ名前で入れます。ほかの認証方式の登録では、主体のメタデータを入れません（`apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts`）。
- `apps/hono/src/oidc-provider/features/mtls/subject.ts` の `registeredCertificateSubjectOf()` が、認証のときに、クライアントの `RegisteredClient` のメンバーと、登録したメタデータ（`registrationMetadata`）から主体を集めます。値を持つ種類がちょうど一つでないときと、その値が空でない文字列でないときは、`undefined` を返します。
- 同じファイルの `presentsRegisteredSubject()` が、主体が `undefined` のクライアントに `false` を返すので、証明書がどの値と一致していても認証されません（`apps/hono/src/oidc-provider/features/mtls/subject.ts`）。
- Next.js は、同じ関数を `apps/nextjs/src/app/_oidc-provider/features/mtls/subject.ts` と `apps/nextjs/src/app/_oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts` に持ちます。

## 確かめ方

- 動的クライアント登録へのリクエストで、主体のメタデータが無い登録、二つある登録、四つある登録を 400 の `invalid_client_metadata` で拒否し、何も保存しないことを確かめました（Hono と Next.js）。値が文字列でない登録と、IP アドレスとして読めない登録も確かめました（Hono）。
- 静的に登録したクライアントは、主体が無いものと二つあるものを、トークンエンドポイントが 401 の `invalid_client` で拒否することを確かめました（Hono）。
- OIDF Conformance Suite の FAPI 2.0 のプランは、クライアントを試験者が前もって登録するので、この登録を検査しません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- mTLS の実装を始めたブランチで、この記録を足した。
- 同じブランチで実装した。実装のときに、値の形（空でない文字列、IP アドレスとして読めること）の検査と、ほかの認証方式の登録では主体のメタデータを読まないことを足した。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
