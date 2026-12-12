---
title: "証明書束縛を登録したクライアントが証明書を提示しなかったとき"
description: tls_client_certificate_bound_access_tokens を登録したクライアントのトークンリクエストにクライアント証明書が無いときに、OP が何をするか。
status: implemented
assessment: needs-choice
specs:
  - RFC 8705 §3.4
  - RFC 6749 §5.2
  - RFC 8705 §2
  - RFC 9449 §5.2
focus: [hasCert, tokenError]
tests:
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › a client registered for certificate-bound access tokens › should reject a token request with %s as invalid_request, and issue nothing'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › a client registered for certificate-bound access tokens › should answer a failed client authentication before the missing certificate'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token of a client registered for certificate-bound access tokens › should reject a request without a client certificate as invalid_request'
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A（拒否する）、エラーコードは invalid_request }
prs: [305]
---

## このページを読む目的

証明書束縛を登録したクライアントが、証明書を提示せずにトークンを求めたときに、OP が何をするかを決めたページです。
束縛を登録したクライアントに、束縛していないトークンを発行してよいかどうかが、ここで決まります。
RFC 8705 は、エラーを返すか発行するかを認可サーバーに任せているので、人と合意して決めました。

## 判断してほしいこと

このケースは、実装の前に「案 A（拒否する）、エラーコードは invalid_request」で合意しています。
読み返して、次の点が合意したときの理解と合っているかを確かめてください。

- 証明書束縛を登録したクライアントの、証明書なしのトークンリクエストは、トークンを発行せずに拒否する。束縛していないトークンは発行しない。
- 拒否は、400 の `invalid_request` で返す。

合意の言葉は「証明書なしのリクエスト」です。
実装は、形の正しくない `Client-Cert` ヘッダーのリクエストも、証明書の値を受け取れなかったリクエストとして、同じに拒否します。
この読み方でよいかも確かめてください。

この合意の後に、一つだけ例外ができました。
証明書に束縛したリフレッシュトークンを、証明書なしで提示したリクエストには、`invalid_request` ではなく `invalid_grant` を返します。
[証明書束縛を登録したパブリッククライアントにリフレッシュトークンを発行するとき](../certificate-bound-refresh-token-of-public-client/) で 2026-12-12 に合意した案が、そのリクエストを `invalid_grant` で拒否するとしているためです。
この例外でよいか、このケースの `invalid_request` に揃えるほうがよいかを、判断してください。

## いま見ているところ

図の「証明書の値を受け取れたか」の分かれ道と、その先の「400 invalid_request を返す」です。
[方針 2](../) の `bindClientCertificate()` は、証明書束縛を登録したクライアントのリクエストで、読み取りの関数が返した値を `requireClientCertificate()` に渡します。
`requireClientCertificate()` は、値が `undefined` のときに `invalid_request` のエラーを投げ、ステップがそれを 400 の応答に変えます。
この確認は、クライアント認証と、`DPoP` ヘッダーの確認の後にあります。
このケースは、その拒否と、エラーコードを決めた検討です。

## したこと

`tls_client_certificate_bound_access_tokens: true` を登録したクライアントのトークンリクエストに、クライアント証明書の値が無ければ、トークンを発行せず、400 の `invalid_request` で拒否します。束縛していないトークン（Bearer）は発行しません。

クライアント証明書の値が無いとは、OP がそのリクエストについて証明書の値を受け取れなかったことです。受け取り方は [クライアント証明書の値を受け取るとき](../../client-certificate/client-certificate-source/) に書いています。

この確認はクライアント認証の後に行います。`tls_client_auth` か `self_signed_tls_client_auth` で認証するクライアントが証明書を提示しなければ、その前にクライアント認証が `invalid_client` で失敗します（RFC 8705 §2）。そのため、この記録が当てはまるのは、`private_key_jwt` などほかの方法で認証するクライアントと、パブリッククライアントです。

クライアントが DPoP proof を送ったときは、[証明書束縛を登録したクライアントが DPoP proof を送ったとき](../certificate-bound-client-with-dpop-proof/) で扱います。

証明書に束縛したリフレッシュトークンを提示したリクエストは、この確認の前に、リフレッシュトークンの束縛を確かめるブロックを通ります。
そのリクエストに証明書の値が無ければ、そのブロックが 400 の `invalid_grant` で拒否するので、この確認には届きません（[証明書束縛を登録したパブリッククライアントにリフレッシュトークンを発行するとき](../certificate-bound-refresh-token-of-public-client/)）。
束縛していないリフレッシュトークンを提示したリクエストと、ほかのグラントのリクエストは、これまでどおり `invalid_request` で拒否します。

## 根拠

実装しているのは、証明書束縛を登録したクライアントの、証明書の値が無いトークンリクエストへの応答です。
これを決めるには、仕様で 2 つのことを確かめる必要がありました。
このリクエストを拒否すると決まっているかと、拒否するときのエラーコードが決まっているかです。

**なぜこの条文を引くか**：まず、束縛を使う意思を登録したクライアントが、証明書なしでトークンを求めたときの扱いを確かめます。
クライアントのメタデータ `tls_client_certificate_bound_access_tokens` を定める §3.4 に、この場合の注記があります。

> tls_client_certificate_bound_access_tokens
>    OPTIONAL.  Boolean value used to indicate the client's intention
>    to use mutual-TLS client certificate-bound access tokens.  If
>    omitted, the default value is "false".
>
> Note that if a client that has indicated the intention to use mutual-
> TLS client certificate-bound tokens makes a request to the token
> endpoint over a non-mutual-TLS connection, it is at the authorization
> server's discretion as to whether to return an error or issue an
> unbound token.
>
> — RFC 8705 §3.4

**この条文から決まること**：クライアントは、このメタデータで、証明書束縛のトークンを使う意思を表します。
その意思を表したクライアントが、mTLS でない接続でトークンを求めたときに、エラーを返すか、束縛していないトークンを発行するかは、認可サーバーの裁量です。
エラーを返すときのエラーコードは、書かれていません。

**なぜこの条文を引くか**：次に、拒否するときに使えるエラーコードを確かめます。
トークンエンドポイントのエラーレスポンスのコードを定めるのは、RFC 6749 §5.2 です。

> invalid_request
>       The request is missing a required parameter, includes an
>       unsupported parameter value (other than grant type),
>       repeats a parameter, includes multiple credentials,
>       utilizes more than one mechanism for authenticating the
>       client, or is otherwise malformed.
>
> — RFC 6749 §5.2

**この条文から決まること**：`invalid_request` は、必要なパラメータが欠けているリクエストや、そのほかの形の正しくないリクエストを表すコードです。
RFC 8705 はエラーコードを決めていないので、証明書の無いリクエストにこのコードを使うかどうかは、この条文からも決まりません。

2 つの条文を合わせて読むと、RFC 8705 §3.4 は、エラーを返すか、束縛していないトークンを発行するかを認可サーバーの裁量としていて、エラーコードも決めていません。
そのため、拒否するかどうかと、エラーコードの両方に選ぶ余地があります。

「したこと」と「比べた案」は、このほかに 2 つの条文に触れています。

**なぜこの条文を引くか**：「したこと」に、証明書で認証するクライアントが証明書を提示しなければ、この確認の前にクライアント認証が失敗する、と書きました。
証明書によるクライアント認証の失敗を定めるのは、RFC 8705 §2 です。

> The authorization server MUST enforce the binding
> between client and certificate, as described in either Section 2.1 or
> 2.2 below.  If no certificate is presented, or that which is
> presented doesn't match that which is expected for the given
> "client_id", the authorization server returns a normal OAuth 2.0
> error response per Section 5.2 of [RFC6749] with the "invalid_client"
> error code to indicate failed client authentication.
>
> — RFC 8705 §2

**この条文から決まること**：証明書で認証するクライアントが証明書を提示しなければ、認可サーバーは `invalid_client` のエラーを返します。
そのリクエストは、クライアント認証で終わり、束縛の確認には届きません。

**なぜこの条文を引くか**：「比べた案」に、案 A は、DPoP の束縛を登録したクライアントの扱いと揃う、と書きました。
その扱いを定めるのは、DPoP のクライアントのメタデータを定める RFC 9449 §5.2 です。

> dpop_bound_access_tokens:  A boolean value specifying whether the
>    client always uses DPoP for token requests.  If omitted, the
>    default value is false.
>
> If the value is true, the authorization server MUST reject token
> requests from the client that do not contain the DPoP header.
>
> — RFC 9449 §5.2

**この条文から決まること**：`dpop_bound_access_tokens` を `true` で登録したクライアントのトークンリクエストに `DPoP` ヘッダーが無ければ、認可サーバーは拒否しなければなりません。
証明書束縛のメタデータには、これにあたる定めがありません。上に引いた §3.4 の注記のとおり、認可サーバーの裁量です。

## 比べた案

拒否するかどうか：

- **案 A（推奨）**：拒否する。クライアントが登録した意思に反する、束縛していないトークンが出回らない。`dpop_bound_access_tokens` を登録したクライアントに DPoP proof が無いときに拒否する扱い（RFC 9449 §5.2）と揃う。FAPI 2.0 が求める「送信者制約のアクセストークンだけを発行する」とも合う。mTLS を使えない経路から来たリクエストは、トークンを得られない。
- **案 B**：束縛していないトークンを発行する。どの経路からでもトークンを得られるが、盗まれると誰でも使えるトークンが、束縛を登録したクライアントに発行される。

拒否するときのエラーコード：

- **`invalid_request`（推奨）**：リクエストに必要なもの（証明書）が欠けていることを表す。クライアント認証は成功しているので `invalid_client` は合わず、グラント自体は有効なので `invalid_grant` も合わない。
- **`invalid_grant`**：グラントは有効なので、意味が合わない。
- **`invalid_client`**：クライアント認証に失敗したことを表すコードなので、ほかの方法で認証に成功したクライアントには合わない。

## 確かめ方

- apps/hono の `bind-client-certificate.test.ts`（先頭の `tests` 欄）で、証明書束縛を登録したクライアントの、`Client-Cert` ヘッダーの無いリクエストと、読めない `Client-Cert` ヘッダーのリクエストを 400 の `invalid_request` で拒否し、認可コードを使用済みにしないこと、クライアントの認証に失敗したリクエストには `invalid_client` を先に返すことを確かめています。
- apps/nextjs のトークンエンドポイントのテストでも、証明書の無いリクエストの拒否を確かめています。
- OIDF Conformance Suite の FAPI 2.0 のプラン（`fapi2-security-profile-final-test-plan`）は、送信者制約が MTLS のとき、`fapi2-security-profile-final-ensure-holder-of-key-required` で、証明書の無いトークンリクエストが TLS の切断か 4xx で終わることを検査します。`private_key_jwt` で認証するクライアントには、`invalid_request`、`invalid_grant`、`invalid_client` のどれかを認めます。このプランの MTLS の組み合わせは、tests/conformance にまだ足していません（足したのは private_key_jwt + DPoP の組み合わせだけです）。

## 合意

- 2026-12-10：会話でまとめて「案 A（拒否する）、エラーコードは invalid_request」で合意した。mTLS の実装方針のまとめを示し、この方針をもとに実装したいと言った。まとめには、合意したこととして次が書かれていた。証明書束縛を登録したクライアントの、証明書なしのリクエストは、invalid_request で拒否する。

## 経緯

- mTLS（RFC 8705）の実装方針を決めたブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。そのブランチの記録には、次の合意が書かれていた。
  - 2026-12-06：会話で個別に「案 A（拒否する）、エラーコードは invalid_request」で合意した。DPoP との併用ルールをメモの表のとおりにし、拒否は invalid_request で返す案に、「書いていることはそれでよい」と答えた。
- mTLS の実装を始めたブランチで、この記録をいまの台帳の形（対応とケースの二段）へ移した。合意の節には、実装を始めた会話でその人が言ったことを書き直した。
- 証明書の無いリクエストの拒否を実装した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、この記録を実装方針「トークンエンドポイントで、アクセストークンを証明書に束縛する」の下へ移し、読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、比べた案、合意は変えていない。
- 2026-12-12 に、パブリッククライアントのリフレッシュトークンを証明書に束縛するケースが合意されて実装された。証明書に束縛したリフレッシュトークンを証明書なしで提示したリクエストは、この確認より前のブロックが `invalid_grant` で拒否するようになったので、「したこと」にその場合を書き足し、「判断してほしいこと」に、この例外でよいかの問いを足した。この確認のコードと、合意は変えていない。
- 根拠に原文を示すようにした PR #307 が main に入ったので、PR #305 で、「したこと」と「比べた案」が触れていた RFC 8705 §2 と RFC 9449 §5.2 の原文を、根拠に引いた。振る舞いと、比べた案は変えていない。
