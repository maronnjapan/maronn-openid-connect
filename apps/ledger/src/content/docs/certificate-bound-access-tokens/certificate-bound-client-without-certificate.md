---
title: "証明書束縛を登録したクライアントが証明書を提示しなかったとき"
description: tls_client_certificate_bound_access_tokens を登録したクライアントのトークンリクエストにクライアント証明書が無いときに、OP が何をするか。
status: implemented
assessment: needs-choice
specs:
  - RFC 8705 §3.4
  - RFC 6749 §5.2
tests:
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › a client registered for certificate-bound access tokens › should reject a token request with %s as invalid_request, and issue nothing'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › a client registered for certificate-bound access tokens › should answer a failed client authentication before the missing certificate'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token of a client registered for certificate-bound access tokens › should reject a request without a client certificate as invalid_request'
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A（拒否する）、エラーコードは invalid_request }
---

## したこと

`tls_client_certificate_bound_access_tokens: true` を登録したクライアントのトークンリクエストに、クライアント証明書の値が無ければ、トークンを発行せず、400 の `invalid_request` で拒否します。束縛していないトークン（Bearer）は発行しません。

クライアント証明書の値が無いとは、OP がそのリクエストについて証明書の値を受け取れなかったことです。受け取り方は [クライアント証明書の値を受け取るとき](../client-certificate-source/) に書いています。

この確認はクライアント認証の後に行います。`tls_client_auth` か `self_signed_tls_client_auth` で認証するクライアントが証明書を提示しなければ、その前にクライアント認証が `invalid_client` で失敗します（RFC 8705 §2）。そのため、この記録が当てはまるのは、`private_key_jwt` などほかの方法で認証するクライアントと、パブリッククライアントです。

クライアントが DPoP proof を送ったときは、[証明書束縛を登録したクライアントが DPoP proof を送ったとき](../certificate-bound-client-with-dpop-proof/) で扱います。

## 根拠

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

> invalid_request
>       The request is missing a required parameter, includes an
>       unsupported parameter value (other than grant type),
>       repeats a parameter, includes multiple credentials,
>       utilizes more than one mechanism for authenticating the
>       client, or is otherwise malformed.
>
> — RFC 6749 §5.2

RFC 8705 §3.4 は、エラーを返すか、束縛していないトークンを発行するかを認可サーバーの裁量としています。エラーを返すときのエラーコードも決めていません。そのため、拒否するかどうかと、エラーコードの両方に選ぶ余地があります。

## 比べた案

拒否するかどうか：

- **案 A（推奨）**：拒否する。クライアントが登録した意思に反する、束縛していないトークンが出回らない。`dpop_bound_access_tokens` を登録したクライアントに DPoP proof が無いときに拒否する扱い（RFC 9449 §5.2）と揃う。FAPI 2.0 が求める「送信者制約のアクセストークンだけを発行する」とも合う。mTLS を使えない経路から来たリクエストは、トークンを得られない。
- **案 B**：束縛していないトークンを発行する。どの経路からでもトークンを得られるが、盗まれると誰でも使えるトークンが、束縛を登録したクライアントに発行される。

拒否するときのエラーコード：

- **`invalid_request`（推奨）**：リクエストに必要なもの（証明書）が欠けていることを表す。クライアント認証は成功しているので `invalid_client` は合わず、グラント自体は有効なので `invalid_grant` も合わない。
- **`invalid_grant`**：グラントは有効なので、意味が合わない。
- **`invalid_client`**：クライアント認証に失敗したことを表すコードなので、ほかの方法で認証に成功したクライアントには合わない。

## 実装

トークンエンドポイントのブロック `[bind-client-certificate]` が、クライアント認証の後に拒否します。

- `apps/hono/src/oidc-provider/endpoints/token/pipeline.ts` が、このブロックを、クライアント認証のブロック `[authenticate-client]` の後、どのグラントよりも前に置きます。
- `apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.ts` の `bindClientCertificate()` が、証明書束縛を登録したクライアントのリクエストで、`readClientCertificate()` の返す値を `requireClientCertificate()` に渡します。
- `apps/hono/src/oidc-provider/features/mtls/binding.ts` の `requireClientCertificate()` が、証明書の値が `undefined` のときに、`invalid_request` の `MtlsError` を投げます。
- `apps/hono/src/oidc-provider/features/mtls/error-responses.ts` の `tokenEndpointErrorOf()` が、それを 400 の `TokenEndpointError` に変えます。束縛を返さずに投げるので、トークンは発行されません。
- Next.js は、同じ関数を `apps/nextjs/src/app/_oidc-provider/features/mtls` に持ち、`apps/nextjs/src/app/token/route.ts` の同じブロックから呼びます。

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
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
