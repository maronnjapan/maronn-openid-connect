---
title: "証明書束縛を登録していないクライアントが証明書を提示したとき"
description: tls_client_certificate_bound_access_tokens を登録していないクライアントが、クライアント証明書を提示してトークンを求めたときに、OP がトークンを何に束縛するか。
status: implemented
assessment: needs-choice
specs:
  - RFC 8705 §3.4
  - RFC 8705 §4
  - RFC 9449 §5.2
focus: [bound, dpop, choose]
tests:
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › a client that did not register certificate-bound access tokens › should issue an unbound Bearer token to a request that presents a certificate'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › a client that did not register certificate-bound access tokens › should bind the token of a request with a certificate and a DPoP proof to the DPoP key alone'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › a client that did not register certificate-bound access tokens › should issue an unbound Bearer token to a request without a certificate'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token of a client that registered no binding › should issue an unbound Bearer token to a request that presents a certificate'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token of a client that registered no binding › should bind the token of a request with a certificate and a DPoP proof to the DPoP key alone'
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A（束縛しない） }
prs: [305]
---

## このページを読む目的

証明書束縛を登録していないクライアントが、証明書を提示してトークンを求めたときに、OP がトークンを何に束縛するかを決めたページです。
クライアント証明書は、トークンの束縛のためだけでなく、クライアント認証のためにも提示されます。
証明書の提示を、束縛の意思表示として扱うかどうかを、ここで決めています。
RFC 8705 はこの場合を書いていないので、人と合意して決めました。

## 判断してほしいこと

このケースは、実装の前に「案 A（束縛しない）」で合意しています。
読み返して、次の点が合意したときの理解と合っているかを確かめてください。

- どちらの束縛も登録していないクライアントが証明書だけを提示したときは、束縛しないトークン（`Bearer`）を発行する。
- 証明書と DPoP proof の両方を提示したときは、DPoP の鍵に束縛する。証明書は、クライアント認証にだけ使う。
- 証明書に束縛するのは、`tls_client_certificate_bound_access_tokens: true` を登録したクライアントだけにする。

## いま見ているところ

図の「証明書束縛を登録したクライアントか」の分かれ道で、「登録していない」へ進んだ先です。
[方針 2](../) の `bindClientCertificate()` は、最初の行で登録を確かめ、登録していないクライアントには、証明書も `DPoP` ヘッダーも読まずに `undefined` を返します。
その後で、「DPoP のブロックが束縛を決める」がこれまでどおり動き、「束縛を一つに決める」が `certificateTokenBinding ?? dpopTokenBinding` で DPoP の束縛を選びます。
このケースは、登録していないクライアントには何も決めないことを決めた検討です。

## したこと

`tls_client_certificate_bound_access_tokens` を登録していない（省略したか `false` の）クライアントがクライアント証明書を提示しても、アクセストークンを証明書に束縛しません。トークンを何に束縛するかは、これまでと同じく DPoP proof で決まります。

| リクエスト | 発行するトークン |
| --- | --- |
| 証明書だけ | 束縛しない（`Bearer`） |
| 証明書と DPoP proof | DPoP の鍵に束縛する。証明書はクライアント認証にだけ使う |

`dpop_bound_access_tokens: true` を登録したクライアントは、これまでと同じく DPoP proof が無ければ拒否します（RFC 9449 §5.2）。証明書を提示していても変わりません。

証明書に束縛するのは、`tls_client_certificate_bound_access_tokens: true` を登録したクライアントだけです。

送信者制約のないトークンを発行しない設定（[束縛の無いトークンリクエストが届いたとき](../../../fapi-2-0-foundation/sender-constrained-access-tokens/unbound-request-when-sender-constraint-required/)）の OP では、登録していないクライアントが証明書だけを提示したリクエストは、束縛が決まらないので `invalid_request` で拒否されます。

## 根拠

実装しているのは、証明書束縛を登録していないクライアントが証明書を提示したときに、証明書への束縛を作らない処理です。
これを決めるには、仕様で 2 つのことを確かめる必要がありました。
束縛を使う意思が何で表されるかと、証明書の提示と束縛が結び付いているかです。

**なぜこの条文を引くか**：まず、クライアントが証明書束縛を使う意思を、何で表すかを確かめます。
定めるのは、クライアントのメタデータの §3.4 です。

> tls_client_certificate_bound_access_tokens
>    OPTIONAL.  Boolean value used to indicate the client's intention
>    to use mutual-TLS client certificate-bound access tokens.  If
>    omitted, the default value is "false".
>
> — RFC 8705 §3.4

**この条文から決まること**：意思は、メタデータ `tls_client_certificate_bound_access_tokens` で表し、省略したときは `false` です。
意思を表していないクライアントが証明書を提示したときに、束縛してよいかどうかは、書かれていません。

**なぜこの条文を引くか**：次に、証明書を提示することが、束縛を求めることと同じかどうかを確かめます。
mTLS のクライアント認証と束縛の関係を述べているのは、§4 です。

> Mutual-TLS OAuth client authentication and certificate-bound access
> tokens can be used independently of each other.
>
> — RFC 8705 §4

**この条文から決まること**：mTLS のクライアント認証と、証明書束縛のアクセストークンは、互いに独立に使えます。
そのため、証明書でクライアントを認証し、トークンは証明書に束縛しない、という使い方があります。
証明書を提示したら束縛しなければならない、とも、束縛してはならない、とも書かれていません。

2 つの条文を合わせて読むと、意思はメタデータで表すと決まっていますが、意思を表していないクライアントの証明書の扱いは決まっていません。
そのため、証明書の提示だけで束縛するかどうかに選ぶ余地があります。

「したこと」は、このほかに DPoP の条文に触れています。

**なぜこの条文を引くか**：「したこと」に、DPoP の束縛を登録したクライアントは、証明書を提示していても、DPoP proof が無ければ拒否する、と書きました。
その拒否を定めるのは、DPoP のクライアントのメタデータを定める RFC 9449 §5.2 です。

> dpop_bound_access_tokens:  A boolean value specifying whether the
>    client always uses DPoP for token requests.  If omitted, the
>    default value is false.
>
> If the value is true, the authorization server MUST reject token
> requests from the client that do not contain the DPoP header.
>
> — RFC 9449 §5.2

**この条文から決まること**：`dpop_bound_access_tokens` を `true` で登録したクライアントのトークンリクエストに `DPoP` ヘッダーが無ければ、認可サーバーは拒否しなければなりません。
条文は、証明書を提示したリクエストを例外にしていません。

## 比べた案

- **案 A（推奨）**：束縛しない。証明書の提示は TLS の層のことで、束縛の意思表示にならない。mTLS でクライアント認証し、トークンは DPoP の鍵に束縛する組み合わせ（FAPI 2.0 の認定の一つ）がそのまま動く。証明書に束縛したいクライアントは、メタデータの登録が要る。
- **案 B**：証明書を提示したら、登録が無くても証明書に束縛する。登録の手間が無い。mTLS で認証し、証明書を使わない経路でトークンを使うクライアントが、トークンを使えなくなる。DPoP proof も一緒に送られたときに、どちらに束縛するかを別に決める必要がある。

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
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、この記録を実装方針「トークンエンドポイントで、アクセストークンを証明書に束縛する」の下へ移し、読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、比べた案、合意は変えていない。
- 根拠に原文を示すようにした PR #307 が main に入ったので、PR #305 で、「したこと」が触れていた RFC 9449 §5.2 の原文を、根拠に引いた。振る舞いと、比べた案は変えていない。
