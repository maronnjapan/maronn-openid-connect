---
title: "証明書束縛を登録していないクライアントが証明書を提示したとき"
description: tls_client_certificate_bound_access_tokens を登録していないクライアントが、クライアント証明書を提示してトークンを求めたときに、OP がトークンを何に束縛するか。
status: implemented
assessment: needs-choice
specs:
  - RFC 8705 §3.4
  - RFC 8705 §4
tests:
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › a client that did not register certificate-bound access tokens › should issue an unbound Bearer token to a request that presents a certificate'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › a client that did not register certificate-bound access tokens › should bind the token of a request with a certificate and a DPoP proof to the DPoP key alone'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › a client that did not register certificate-bound access tokens › should issue an unbound Bearer token to a request without a certificate'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token of a client that registered no binding › should issue an unbound Bearer token to a request that presents a certificate'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token of a client that registered no binding › should bind the token of a request with a certificate and a DPoP proof to the DPoP key alone'
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A（束縛しない） }
---

## したこと

`tls_client_certificate_bound_access_tokens` を登録していない（省略したか `false` の）クライアントがクライアント証明書を提示しても、アクセストークンを証明書に束縛しません。トークンを何に束縛するかは、これまでと同じく DPoP proof で決まります。

| リクエスト | 発行するトークン |
| --- | --- |
| 証明書だけ | 束縛しない（`Bearer`） |
| 証明書と DPoP proof | DPoP の鍵に束縛する。証明書はクライアント認証にだけ使う |

`dpop_bound_access_tokens: true` を登録したクライアントは、これまでと同じく DPoP proof が無ければ拒否します（RFC 9449 §5.2）。証明書を提示していても変わりません。

証明書に束縛するのは、`tls_client_certificate_bound_access_tokens: true` を登録したクライアントだけです。

送信者制約のないトークンを発行しない設定（[束縛の無いトークンリクエストが届いたとき](../../fapi-2-0-foundation/unbound-request-when-sender-constraint-required/)）の OP では、登録していないクライアントが証明書だけを提示したリクエストは、束縛が決まらないので `invalid_request` で拒否されます。

## 根拠

> tls_client_certificate_bound_access_tokens
>    OPTIONAL.  Boolean value used to indicate the client's intention
>    to use mutual-TLS client certificate-bound access tokens.  If
>    omitted, the default value is "false".
>
> — RFC 8705 §3.4

> Mutual-TLS OAuth client authentication and certificate-bound access
> tokens can be used independently of each other.
>
> — RFC 8705 §4

RFC 8705 §3.4 は、証明書束縛のトークンを使う意思をクライアントのメタデータで表すと定め、省略したときは `false` としています。一方で、意思を示していないクライアントが証明書を提示したときに束縛してよいかどうかは書いていません。§4 は、mTLS のクライアント認証と証明書束縛を互いに独立に使えるとしています。そのため、証明書の提示だけで束縛するかどうかに選ぶ余地があります。

## 比べた案

- **案 A（推奨）**：束縛しない。証明書の提示は TLS の層のことで、束縛の意思表示にならない。mTLS でクライアント認証し、トークンは DPoP の鍵に束縛する組み合わせ（FAPI 2.0 の認定の一つ）がそのまま動く。証明書に束縛したいクライアントは、メタデータの登録が要る。
- **案 B**：証明書を提示したら、登録が無くても証明書に束縛する。登録の手間が無い。mTLS で認証し、証明書を使わない経路でトークンを使うクライアントが、トークンを使えなくなる。DPoP proof も一緒に送られたときに、どちらに束縛するかを別に決める必要がある。

## 実装

トークンエンドポイントのブロック `[bind-client-certificate]` が、登録していないクライアントには何も決めず、束縛を DPoP のブロックに任せます。

- `apps/hono/src/oidc-provider/features/mtls/binding.ts` の `tlsClientCertificateBoundAccessTokensOf()` が、クライアントの `tlsClientCertificateBoundAccessTokens` か、動的クライアント登録のメタデータ（`registrationMetadata`）の `tls_client_certificate_bound_access_tokens` が真偽値の `true` のときだけ、`true` を返します。
- `apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.ts` の `bindClientCertificate()` が、それが `false` のクライアントには、証明書も `DPoP` ヘッダーも読まずに `undefined` を返します。
- `apps/hono/src/oidc-provider/endpoints/token/pipeline.ts` が、`certificateTokenBinding ?? dpopTokenBinding` で、mTLS のブロックが決めなかったときに DPoP のブロック（`verifyDpopTokenRequest()`）の値を使います。どちらも決めなければ `Bearer` のトークンを発行します。
- 証明書は、クライアント認証のブロック（`apps/hono/src/oidc-provider/features/mtls/steps/authenticate-mtls-client.ts` の `authenticateMtlsTokenClient()`）が、束縛とは別に読みます。
- Next.js は、同じ関数を `apps/nextjs/src/app/_oidc-provider/features/mtls` に持ち、`apps/nextjs/src/app/token/route.ts` の同じブロックから呼びます。

## 確かめ方

- apps/hono の `bind-client-certificate.test.ts`（先頭の `tests` 欄）で、登録の無いクライアントが証明書だけを提示したときに `cnf` の無い `Bearer` のトークンを発行すること、証明書と DPoP proof を提示したときに `cnf.jkt` だけを持つ `DPoP` のトークンを発行すること、証明書を提示しないときにこれまでどおり発行することを確かめています。
- apps/nextjs のトークンエンドポイントのテストでも、同じ二つの発行を確かめています。
- OIDF Conformance Suite の FAPI 2.0 のプランで、クライアント認証が MTLS、送信者制約が DPoP の組み合わせは、証明書と DPoP proof の両方を提示して DPoP に束縛したトークンを受け取ります。このプランの MTLS の組み合わせは、tests/conformance にまだ足していません（足したのは private_key_jwt + DPoP の組み合わせだけです）。

## 合意

- 2026-12-10：会話でまとめて「案 A（束縛しない）」で合意した。mTLS の実装方針のまとめを示し、この方針をもとに実装したいと言った。まとめには、合意したこととして次が書かれていた。どちらの束縛も登録していないクライアントが証明書だけを出したときは束縛しない（Bearer）。証明書と DPoP proof を出したときは DPoP の鍵に束縛し、証明書は認証にだけ使う。

## 経緯

- mTLS（RFC 8705）の実装方針を決めたブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。そのブランチの記録には、次の合意が書かれていた。
  - 2026-12-06：会話で個別に「案 A（束縛しない）」で合意した。登録の無いクライアントが証明書だけを出したときは束縛しない案と、メモの表（証明書と DPoP proof の両方なら DPoP の鍵に束縛し、証明書はクライアント認証にだけ使う）に、「書いていることはそれでよい」と答えた。
- mTLS の実装を始めたブランチで、この記録をいまの台帳の形（対応とケースの二段）へ移した。合意の節には、実装を始めた会話でその人が言ったことを書き直した。
- 登録していないクライアントのトークンを証明書に束縛しない形で実装した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
