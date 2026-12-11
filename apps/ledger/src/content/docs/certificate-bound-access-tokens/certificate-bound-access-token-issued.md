---
title: "証明書束縛を登録したクライアントが証明書を提示してトークンを求めたとき"
description: tls_client_certificate_bound_access_tokens を登録したクライアントがクライアント証明書を提示したときに、OP がアクセストークンをどう証明書に束縛し、どこに表すか。
status: implemented
assessment: spec-defined
specs:
  - RFC 8705 §3
  - RFC 8705 §3.1
  - RFC 8705 §3.2
  - RFC 8705 §3.3
tests:
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › a client registered for certificate-bound access tokens › should issue an access token whose cnf is the x5t#S256 of the certificate of the request, as a Bearer token'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › a client registered for certificate-bound access tokens › should bind the access token of a refresh to the certificate of the refresh request'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › a client registered for certificate-bound access tokens › should bind the access token of the client_credentials grant'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › introspection of an access token bound to a certificate at the token endpoint › should report the cnf x5t#S256 and the token_type Bearer of a certificate-bound access token'
  - 'apps/hono/src/oidc-provider/features/mtls/feature.test.ts › mtls › should advertise tls_client_certificate_bound_access_tokens, and no aliases when the settings name none'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token of a client registered for certificate-bound access tokens › should issue a Bearer access token whose cnf is the x5t#S256 of the certificate of the request'
  - 'apps/nextjs/src/app/_oidc-provider/features/mtls/feature.test.ts › mtls › should advertise tls_client_certificate_bound_access_tokens, and no aliases when the settings name none'
---

## したこと

`tls_client_certificate_bound_access_tokens: true` を登録したクライアントが、クライアント証明書を提示してトークンを求めたら、発行するアクセストークンをその証明書に束縛します。

- 束縛は、証明書の DER の SHA-256 を、パディングのない base64url にした値（`x5tS256`）で表します。受け取り方は [クライアント証明書の値を受け取るとき](../client-certificate-source/) に書いています。
- JWT のアクセストークンのペイロードに、`cnf` クレームとして `{ "x5t#S256": "<値>" }` を入れます。
- 保存するアクセストークンのレコードにも同じ `cnf` を残し、イントロスペクションのレスポンスの最上位に `cnf` として返します。
- トークンレスポンスの `token_type` は `Bearer` のままです。RFC 8705 は新しい `token_type` を定めていません。
- 束縛は、トークンエンドポイントが発行するすべてのグラントのアクセストークンに付けます。リフレッシュトークンで新しいアクセストークンを求めたときは、そのリクエストで提示された証明書に束縛します。
- リフレッシュトークンは証明書に束縛しません。パブリッククライアントのリフレッシュトークンを束縛するかは、[証明書束縛を登録したパブリッククライアントにリフレッシュトークンを発行するとき](../certificate-bound-refresh-token-of-public-client/) で人の選択を待っています。
- 機能を有効にした OP は、ディスカバリのメタデータに `tls_client_certificate_bound_access_tokens: true` を出します。

束縛するのは、クライアントの登録が `true` のときだけです（[証明書束縛を登録していないクライアントが証明書を提示したとき](../certificate-from-client-without-binding-registration/)）。

## 根拠

> When mutual TLS is used by the client on the connection to the token
> endpoint, the authorization server is able to bind the issued access
> token to the client certificate.  Such a binding is accomplished by
> associating the certificate with the token in a way that can be
> accessed by the protected resource, such as embedding the certificate
> hash in the issued access token directly, using the syntax described
> in Section 3.1, or through token introspection as described in
> Section 3.2.
>
> — RFC 8705 §3

> The value of the
> "x5t#S256" member is a base64url-encoded [RFC4648] SHA-256 [SHS] hash
> (a.k.a., thumbprint, fingerprint, or digest) of the DER encoding
> [X690] of the X.509 certificate [RFC5280].  The base64url-encoded
> value MUST omit all trailing pad '=' characters and MUST NOT include
> any line breaks, whitespace, or other additional characters.
>
> — RFC 8705 §3.1

> The hash is conveyed using the same "cnf" with "x5t#S256"
> member structure as the certificate SHA-256 thumbprint confirmation
> method, described in Section 3.1, as a top-level member of the
> introspection response JSON.
>
> — RFC 8705 §3.2

> tls_client_certificate_bound_access_tokens
>    OPTIONAL.  Boolean value indicating server support for mutual-TLS
>    client certificate-bound access tokens.  If omitted, the default
>    value is "false".
>
> — RFC 8705 §3.3

束縛の表し方（`cnf` の `x5t#S256`）、その値の作り方、イントロスペクションでの返し方、サーバーのメタデータは、RFC 8705 が一つに決めています。この OP のアクセストークンは JWT で、保存したレコードからイントロスペクションに応えるので、§3 が挙げる二つの伝え方の両方に、仕様の形のまま従います。選ぶ余地があるのは、束縛するかどうかを何で決めるかで、それは別のケース（証明書を提示しなかったとき、DPoP proof を送ったとき、登録が無いとき）に記録しています。

## 実装

トークンエンドポイントのブロック `[bind-client-certificate]` が束縛を決め、発行と保存のステップが、その束縛をトークンに入れます。

- `apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.ts` の `bindClientCertificate()` が、`tlsClientCertificateBoundAccessTokensOf()` で登録を確かめ、`readClientCertificate()` で証明書の値を読み、`buildCertificateConfirmation()` で `cnf`（`{ "x5t#S256": "<値>" }`）を作って、`token_type` が `Bearer` の束縛を返します。リフレッシュトークンを束縛する値（`refreshTokenCnf`）は返しません。
- `apps/hono/src/oidc-provider/features/mtls/certificate.ts` の `certificateThumbprintOf()` が、証明書の DER の SHA-256 を、パディングのない base64url にします。
- `apps/hono/src/oidc-provider/endpoints/token/pipeline.ts` が、このブロックをクライアント認証の後、どのグラントよりも前に置き、返った束縛を、機能が答えるグラント（client_credentials、トークン交換、デバイスコード、CIBA）のステップと、認可コードとリフレッシュトークンのグラントの発行のステップへ渡します。
- `apps/hono/src/oidc-provider/endpoints/token/steps/issue-access-token.ts` が、`accessTokenClaimsOf()` の返す `cnf` を、署名する前のアクセストークンのペイロードに入れます。
- `apps/hono/src/oidc-provider/endpoints/token/steps/persist-access-token.ts` が、`accessTokenRecordOf()` の返す `cnf` と `tokenType` を、保存するアクセストークンのレコードに入れます。
- `apps/hono/src/oidc-provider/features/introspection/endpoints/introspection/steps/build-response.ts` が、`withTokenBinding()` で、保存したレコードの `cnf` をイントロスペクションのレスポンスに加えます。
- 3 つの関数は `apps/hono/src/oidc-provider/token-binding.ts` にあります。DPoP のために作ってあったもので、変えていません。
- `apps/hono/src/oidc-provider/features/mtls/feature.ts` が、ディスカバリのメタデータに `tls_client_certificate_bound_access_tokens: true` を足します。
- Next.js は、同じ関数を `apps/nextjs/src/app/_oidc-provider/features/mtls` に持ち、`apps/nextjs/src/app/token/route.ts` の同じブロックから呼びます。

## 確かめ方

- apps/hono の `bind-client-certificate.test.ts`（先頭の `tests` 欄）で、トークンエンドポイントへリクエストを送り、`cnf` の `x5t#S256` が証明書の SHA-256 であること、`token_type` が `Bearer` であること、保存したレコードに同じ `cnf` があること、リフレッシュと client_credentials のアクセストークンも束縛すること、イントロスペクションが `cnf` と `token_type` の `Bearer` を返すことを確かめています。機能のテストで、ディスカバリが `tls_client_certificate_bound_access_tokens: true` を出すことを確かめています。
- apps/nextjs のトークンエンドポイントのテスト（`token/route.test.ts`）でも、束縛したトークンの発行を確かめています。
- OIDF Conformance Suite の FAPI 2.0 のプランは、送信者制約が MTLS の組み合わせで、アクセストークンが証明書に束縛されていることを検査します。このプランの MTLS の組み合わせは、tests/conformance にまだ足していません（足したのは private_key_jwt + DPoP の組み合わせだけです）。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- mTLS の実装を始めたブランチで、この記録を足した。
- 証明書束縛のアクセストークンの発行を実装した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
