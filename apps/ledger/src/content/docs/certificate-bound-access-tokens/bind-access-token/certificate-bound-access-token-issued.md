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
focus: [bind, issue]
tests:
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › a client registered for certificate-bound access tokens › should issue an access token whose cnf is the x5t#S256 of the certificate of the request, as a Bearer token'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › a client registered for certificate-bound access tokens › should bind the access token of a refresh to the certificate of the refresh request'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › a client registered for certificate-bound access tokens › should bind the access token of the client_credentials grant'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › introspection of an access token bound to a certificate at the token endpoint › should report the cnf x5t#S256 and the token_type Bearer of a certificate-bound access token'
  - 'apps/hono/src/oidc-provider/features/mtls/feature.test.ts › mtls › should advertise tls_client_certificate_bound_access_tokens, and no aliases when the settings name none'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token of a client registered for certificate-bound access tokens › should issue a Bearer access token whose cnf is the x5t#S256 of the certificate of the request'
  - 'apps/nextjs/src/app/_oidc-provider/features/mtls/feature.test.ts › mtls › should advertise tls_client_certificate_bound_access_tokens, and no aliases when the settings name none'
prs: [305]
---

## このページを読む目的

証明書束縛を登録したクライアントが証明書を提示したときに、OP が束縛をどう表すかを決めたページです。
この対応の中心になる振る舞いで、同じ方針のほかのケースは、この束縛をいつ作り、いつ作らないかを決めています。
束縛の表し方は RFC 8705 が決めていると見立てたので、合意を待たずに実装しました。
その見立てが条文と合っているかを、確かめてもらうためのページです。

## 判断してほしいこと

人の確認はまだです。
次の点について、条文の読み方と実装が合っているかを確かめてください。

- 束縛を、アクセストークンの JWT の `cnf` と、イントロスペクションのレスポンスの `cnf` の両方で伝える。
- `cnf` の `x5t#S256` の値は、証明書の DER の SHA-256 を、パディングのない base64url にしたものにする。
- `token_type` は `Bearer` のままにする。
- 束縛を、トークンエンドポイントが発行するすべてのグラントのアクセストークンに付ける。
- 束縛の表し方に選ぶ余地は無い、という見立てでよいか。

## いま見ているところ

図の「証明書への束縛を作る」と、その先の「アクセストークンを発行して保存する」です。
[方針 2](../) の `bindClientCertificate()` は、登録、`DPoP` ヘッダー、証明書の 3 つの確認を通ったリクエストに、束縛を返します。
束縛は、`cnf` が `{ "x5t#S256": "<値>" }` で、`token_type` が `Bearer` です。
発行と保存のステップは、渡された束縛を、アクセストークンの JWT と、保存するレコードにそのまま入れます。
このケースは、その束縛の形と、束縛を伝える場所を決めた検討です。

## したこと

`tls_client_certificate_bound_access_tokens: true` を登録したクライアントが、クライアント証明書を提示してトークンを求めたら、発行するアクセストークンをその証明書に束縛します。

- 束縛は、証明書の DER の SHA-256 を、パディングのない base64url にした値（`x5tS256`）で表します。受け取り方は [クライアント証明書の値を受け取るとき](../../client-certificate/client-certificate-source/) に書いています。
- JWT のアクセストークンのペイロードに、`cnf` クレームとして `{ "x5t#S256": "<値>" }` を入れます。
- 保存するアクセストークンのレコードにも同じ `cnf` を残し、イントロスペクションのレスポンスの最上位に `cnf` として返します。
- トークンレスポンスの `token_type` は `Bearer` のままです。RFC 8705 は新しい `token_type` を定めていません。
- 束縛は、トークンエンドポイントが発行するすべてのグラントのアクセストークンに付けます。リフレッシュトークンで新しいアクセストークンを求めたときは、そのリクエストで提示された証明書に束縛します。
- コンフィデンシャルクライアントのリフレッシュトークンは、証明書に束縛しません。パブリッククライアントのリフレッシュトークンは、同じ証明書に束縛します。その束縛は、[証明書束縛を登録したパブリッククライアントにリフレッシュトークンを発行するとき](../certificate-bound-refresh-token-of-public-client/) で扱います。
- 機能を有効にした OP は、ディスカバリのメタデータに `tls_client_certificate_bound_access_tokens: true` を出します。

束縛するのは、クライアントの登録が `true` のときだけです（[証明書束縛を登録していないクライアントが証明書を提示したとき](../certificate-from-client-without-binding-registration/)）。

## 根拠

実装しているのは、証明書への束縛を作り、アクセストークンに入れて伝える処理です。
これを決めるには、仕様で 4 つのことを確かめる必要がありました。
束縛をどこで伝えるか、束縛の値をどう作るか、イントロスペクションでどう返すか、対応していることをどう知らせるかです。

**なぜこの条文を引くか**：まず、束縛を、トークンを受け取る保護リソースへどう伝えるかを確かめます。
証明書束縛のアクセストークンを定めるのは、§3 です。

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

**この条文から決まること**：束縛は、保護リソースが読める形で、証明書とトークンを結び付けて表します。
伝え方として、トークンに証明書のハッシュを入れる方法（§3.1）と、イントロスペクションで返す方法（§3.2）が挙げられています。
この OP のアクセストークンは JWT で、保存したレコードからイントロスペクションに応えるので、二つの伝え方の両方に従います。

**なぜこの条文を引くか**：次に、トークンに入れるハッシュの値を、どう作るかを確かめます。
JWT に入れる確認の方法を定めるのは、§3.1 です。

> The value of the
> "x5t#S256" member is a base64url-encoded [RFC4648] SHA-256 [SHS] hash
> (a.k.a., thumbprint, fingerprint, or digest) of the DER encoding
> [X690] of the X.509 certificate [RFC5280].  The base64url-encoded
> value MUST omit all trailing pad '=' characters and MUST NOT include
> any line breaks, whitespace, or other additional characters.
>
> — RFC 8705 §3.1

**この条文から決まること**：`x5t#S256` の値は、証明書の DER の SHA-256 を、base64url にしたものです。
末尾のパディングを省くことと、改行や空白などの文字を入れないことは、MUST です。
値の作り方に、選ぶ余地はありません。

**なぜこの条文を引くか**：続いて、イントロスペクションで返すときの形を確かめます。
定めるのは、§3.2 です。

> The hash is conveyed using the same "cnf" with "x5t#S256"
> member structure as the certificate SHA-256 thumbprint confirmation
> method, described in Section 3.1, as a top-level member of the
> introspection response JSON.
>
> — RFC 8705 §3.2

**この条文から決まること**：イントロスペクションのレスポンスでは、§3.1 と同じ `cnf` の `x5t#S256` の形で、JSON の最上位のメンバーとして返します。
そのため、JWT に入れる `cnf` と、イントロスペクションで返す `cnf` は、同じ形になります。

**なぜこの条文を引くか**：最後に、OP が証明書束縛に対応することを、クライアントへどう知らせるかを確かめます。
認可サーバーのメタデータを定めるのは、§3.3 です。

> tls_client_certificate_bound_access_tokens
>    OPTIONAL.  Boolean value indicating server support for mutual-TLS
>    client certificate-bound access tokens.  If omitted, the default
>    value is "false".
>
> — RFC 8705 §3.3

**この条文から決まること**：対応していることは、メタデータ `tls_client_certificate_bound_access_tokens` の真偽値で表します。
省略すると `false` と読まれるので、機能を有効にした OP は `true` を出します。

4 つの条文を合わせて読むと、束縛の表し方（`cnf` の `x5t#S256`）、その値の作り方、イントロスペクションでの返し方、サーバーのメタデータは、RFC 8705 が一つに決めています。
選ぶ余地があるのは、束縛するかどうかを何で決めるかで、それは別のケース（証明書を提示しなかったとき、DPoP proof を送ったとき、登録が無いとき）に記録しています。

## 確かめ方

- apps/hono の `bind-client-certificate.test.ts`（先頭の `tests` 欄）で、トークンエンドポイントへリクエストを送り、`cnf` の `x5t#S256` が証明書の SHA-256 であること、`token_type` が `Bearer` であること、保存したレコードに同じ `cnf` があること、リフレッシュと client_credentials のアクセストークンも束縛すること、イントロスペクションが `cnf` と `token_type` の `Bearer` を返すことを確かめています。機能のテストで、ディスカバリが `tls_client_certificate_bound_access_tokens: true` を出すことを確かめています。
- apps/nextjs のトークンエンドポイントのテスト（`token/route.test.ts`）でも、束縛したトークンの発行を確かめています。
- OIDF Conformance Suite の FAPI 2.0 のプランは、送信者制約が MTLS の組み合わせで、アクセストークンが証明書に束縛されていることを検査します。このプランの MTLS の組み合わせは、tests/conformance にまだ足していません（足したのは private_key_jwt + DPoP の組み合わせだけです）。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装します。

## 経緯

- mTLS の実装を始めたブランチで、この記録を足した。
- 証明書束縛のアクセストークンの発行を実装した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、この記録を実装方針「トークンエンドポイントで、アクセストークンを証明書に束縛する」の下へ移し、読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞いと引用は変えていない。
- 2026-12-12 に、パブリッククライアントのリフレッシュトークンを証明書に束縛するケースが合意されて実装されたので、「したこと」の、リフレッシュトークンは束縛しないという項目を、いまの振る舞いに書き直した。このケースが決めたアクセストークンの振る舞いは変えていない。
