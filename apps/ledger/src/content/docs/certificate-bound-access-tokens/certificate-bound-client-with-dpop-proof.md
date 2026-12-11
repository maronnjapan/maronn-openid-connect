---
title: "証明書束縛を登録したクライアントが DPoP proof を送ったとき"
description: tls_client_certificate_bound_access_tokens を登録したクライアントのトークンリクエストに DPoP proof があるときに、OP が何をするか。
status: implemented
assessment: needs-choice
specs:
  - RFC 8705 §3.4
  - RFC 9449 §5
tests:
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › a client registered for certificate-bound access tokens › should reject a token request with a DPoP proof %s as invalid_request'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token of a client registered for certificate-bound access tokens › should reject a request with a DPoP proof as invalid_request'
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A（invalid_request で拒否する） }
---

## したこと

`tls_client_certificate_bound_access_tokens: true` を登録したクライアントのトークンリクエストに `DPoP` ヘッダーがあれば、トークンを発行せず、400 の `invalid_request` で拒否します。クライアント証明書を一緒に提示していても、提示していなくても拒否します。

一つのトークンには一つの束縛だけを付け、どちらに束縛するかはクライアントの登録で決めます。提示が登録と合わないリクエストは拒否します。

`DPoP` ヘッダーは、あるかどうかだけを見ます。値は読まず、DPoP proof として正しいかも確かめません。DPoP の機能を持たない OP でも、同じに拒否します。証明書も無いリクエストには、`DPoP` ヘッダーのエラーを先に返します。

## 根拠

> tls_client_certificate_bound_access_tokens
>    OPTIONAL.  Boolean value used to indicate the client's intention
>    to use mutual-TLS client certificate-bound access tokens.  If
>    omitted, the default value is "false".
>
> — RFC 8705 §3.4

> An authorization server MAY elect to issue access tokens that are not
> DPoP bound, which is signaled to the client with a value of Bearer in
> the token_type parameter of the access token response per [RFC6750].
>
> — RFC 9449 §5

RFC 8705 と RFC 9449 のどちらも、証明書束縛を登録したクライアントが DPoP proof を送ったときの扱いを書いていません。RFC 9449 §5 は、DPoP proof を受け取っても DPoP に束縛しないトークンを発行してよいとしているので、DPoP proof を使わずに証明書へ束縛する道もあります。そのため、選ぶ余地があります。

## 比べた案

- **案 A（推奨）**：`invalid_request` で拒否する。登録と提示が食い違うことを、クライアントがすぐに知る。DPoP のつもりで送ったクライアントに、`token_type` が `Bearer` の証明書束縛のトークンが届く食い違いが起きない。DPoP proof を常に送るクライアントは、証明書束縛を登録できない。
- **案 B**：DPoP proof を使わず、証明書に束縛する。RFC 9449 §5 が認める扱いで、どちらも送るクライアントがそのまま動く。使わない DPoP proof を検証するかどうかを決める必要があり、クライアントは設定の誤りに気づきにくい。
- **案 C**：証明書と DPoP の鍵の両方に束縛する（`cnf` に `x5t#S256` と `jkt`）。UserInfo などの保護リソースが両方を確かめる必要があり、`token_type` の扱いも複雑になる。FAPI 2.0 は一方だけを求める。

## 実装

トークンエンドポイントのブロック `[bind-client-certificate]` が、証明書を読む前に拒否します。

- `apps/hono/src/oidc-provider/features/mtls/request.ts` の `mtlsRequestOf()` が、`DPoP` ヘッダーの値を取り出します。ヘッダーが無ければ `null` にします。DPoP の機能のファイルは import しません。
- `apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.ts` の `bindClientCertificate()` が、証明書束縛を登録したクライアントのリクエストで、最初に `rejectDpopProofOfCertificateBoundClient()` を呼びます。証明書があるかどうかは、その後に確かめます。
- `apps/hono/src/oidc-provider/features/mtls/binding.ts` の `rejectDpopProofOfCertificateBoundClient()` が、値が `null` でなければ `invalid_request` の `MtlsError` を投げます。値の中身は読みません。
- `apps/hono/src/oidc-provider/features/mtls/error-responses.ts` の `tokenEndpointErrorOf()` が、それを 400 の `TokenEndpointError` に変えます。
- Next.js は、同じ関数を `apps/nextjs/src/app/_oidc-provider/features/mtls` に持ち、`apps/nextjs/src/app/token/route.ts` の同じブロックから呼びます。

## 確かめ方

- apps/hono の `bind-client-certificate.test.ts`（先頭の `tests` 欄）で、証明書束縛を登録したクライアントの DPoP proof 付きのリクエストを、証明書のあるときも無いときも 400 の `invalid_request` で拒否することを確かめています。
- apps/nextjs のトークンエンドポイントのテストでも、同じ拒否を確かめています。
- OIDF Conformance Suite の FAPI 2.0 のプランは、1 回の実行で送信者制約を MTLS か DPoP の一方だけにするので、この組み合わせを検査しません。

## 合意

- 2026-12-10：会話でまとめて「案 A（invalid_request で拒否する）」で合意した。mTLS の実装方針のまとめを示し、この方針をもとに実装したいと言った。まとめには、合意したこととして次が書かれていた。証明書束縛を登録したクライアントの、DPoP proof ありのリクエストは、invalid_request で拒否する。

## 経緯

- mTLS（RFC 8705）の実装方針を決めたブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。そのブランチの記録には、次の合意が書かれていた。
  - 2026-12-06：会話で個別に「案 A（invalid_request で拒否する）」で合意した。DPoP との併用ルールをメモの表のとおりにし、拒否は invalid_request で返す案に、「書いていることはそれでよい」と答えた。メモの表は、証明書束縛を登録したクライアントの DPoP proof 付きのリクエストを、証明書の有無によらず拒否としている。
- mTLS の実装を始めたブランチで、この記録をいまの台帳の形（対応とケースの二段）へ移した。合意の節には、実装を始めた会話でその人が言ったことを書き直した。
- DPoP proof を送ったリクエストの拒否を実装した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
