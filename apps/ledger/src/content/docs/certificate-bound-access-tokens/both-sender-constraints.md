---
title: "DPoP の束縛と証明書束縛の両方を登録しようとしたとき"
description: dpop_bound_access_tokens と tls_client_certificate_bound_access_tokens の両方を true にしたクライアントの登録に、OP が何をするか。
status: implemented
assessment: needs-choice
specs:
  - RFC 8705 §3.4
  - RFC 9449 §5.2
tests:
  - 'apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.test.ts › registerMtlsClientMetadata › should refuse a registration with both tls_client_certificate_bound_access_tokens and dpop_bound_access_tokens true, and store nothing'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.test.ts › registerMtlsClientMetadata › called by itself › should refuse both bindings when dpop_bound_access_tokens true is in %s'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › a client registered for both certificate-bound and DPoP-bound access tokens › should reject a request with a certificate and no DPoP proof'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › a client registered for both certificate-bound and DPoP-bound access tokens › should reject a request with a certificate and a DPoP proof'
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A（登録を拒否する） }
---

## したこと

`dpop_bound_access_tokens: true` と `tls_client_certificate_bound_access_tokens: true` の両方を持つクライアントの登録を拒否します。動的クライアント登録（`POST /register`）では、400 の `invalid_client_metadata` を返します。

一つのトークンには一つの束縛だけを付け、どちらに束縛するかはクライアントの登録で決めます。両方を `true` にした登録は、どちらに束縛するかが決まらないので受け付けません。

登録を拒否するのは、動的クライアント登録だけです。設定やデータベースに直接書いたクライアント（`RegisteredClient` の `tlsClientCertificateBoundAccessTokens` と `dpopBoundAccessTokens` の両方が `true`）は、登録の時点では検査しません。dpop の機能も有効にした OP では、そのクライアントのトークンリクエストは、DPoP proof があれば証明書束縛の検査が（`invalid_request`）、無ければ DPoP の束縛の検査が（`invalid_dpop_proof`）拒否するので、トークンは発行されません。`RegisteredClient` の説明に、両方を `true` にしないことを書いています。

## 根拠

> tls_client_certificate_bound_access_tokens
>    OPTIONAL.  Boolean value used to indicate the client's intention
>    to use mutual-TLS client certificate-bound access tokens.  If
>    omitted, the default value is "false".
>
> — RFC 8705 §3.4

> dpop_bound_access_tokens:  A boolean value specifying whether the
>    client always uses DPoP for token requests.  If omitted, the
>    default value is false.
>
> — RFC 9449 §5.2

二つのメタデータは別々の仕様が定めていて、両方を `true` にした登録の扱いは、どちらの仕様も書いていません。そのため、選ぶ余地があります。

## 比べた案

- **案 A（推奨）**：登録を拒否する。トークンの束縛が一つに決まり、トークンエンドポイントと UserInfo の判定が単純になる。両方に束縛したいクライアントは登録できない。
- **案 B**：登録を受け付け、証明書と DPoP の鍵の両方に束縛する。両方を求めるクライアントに応えられる。`cnf` に二つの確認を持つトークンと、その `token_type`、保護リソースでの確かめ方を決める必要がある。FAPI 2.0 は一方だけを求める。
- **案 C**：登録を受け付け、トークンリクエストで提示されたほうに束縛する。登録の誤りを受け入れられるが、同じクライアントのトークンの束縛がリクエストごとに変わる。

## 実装

動的クライアント登録のブロック `[validate-mtls-client-metadata]` が、DPoP のメタデータを登録するブロックの後で拒否します。

- `apps/hono/src/oidc-provider/features/dynamic-client-registration/endpoints/register/pipeline.ts` が、このブロックで `registerMtlsClientMetadata()` を呼びます。渡すクライアントは、前のブロック（DPoP の機能）が `dpop_bound_access_tokens` を足したものです。
- `apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts` の `registerMtlsClientMetadata()` が、`tls_client_certificate_bound_access_tokens` が `true` で、登録するメタデータの `dpop_bound_access_tokens` も `true` のときに、400 の `invalid_client_metadata` のレスポンスを返します。真偽値でない値（文字列の `"true"` など）も、同じエラーで拒否します。拒否した登録は保存しません。
- 静的に登録したクライアントは、登録の時点では検査しません。`apps/hono/src/oidc-provider/features/mtls/config.ts` の `tlsClientCertificateBoundAccessTokens` の説明に、`dpopBoundAccessTokens` と両方を `true` にしないことを書きました。
- Next.js は、同じステップを `apps/nextjs/src/app/_oidc-provider/features/mtls/steps/validate-mtls-client-metadata.ts` に持ち、`apps/nextjs/src/app/(dynamic-client-registration)/register/route.ts` の同じブロックから呼びます。

## 確かめ方

- apps/hono の `validate-mtls-client-metadata.test.ts`（先頭の `tests` 欄）で、登録エンドポイントへリクエストを送り、両方を `true` にした登録を 400 の `invalid_client_metadata` で拒否して何も保存しないことを確かめています。
- `bind-client-certificate.test.ts` で、両方を `true` にして直接登録したクライアントのトークンリクエストが、DPoP proof のあるときも無いときも拒否されることを確かめています。
- apps/nextjs には、この登録の拒否を名指すテストはありません。ステップのファイルは apps/hono と同じ内容で、登録エンドポイントのテスト（`register/route.test.ts`）が、機能が既定値の `false` を登録して返すことを確かめています。
- OIDF Conformance Suite の FAPI 2.0 のプランは、クライアントを試験者が前もって登録するので、この登録を検査しません。

## 合意

- 2026-12-10：会話でまとめて「案 A（登録を拒否する）」で合意した。mTLS の実装方針のまとめを示し、この方針をもとに実装したいと言った。まとめには、合意したこととして次が書かれていた。DPoP の束縛と証明書束縛の両方を true で登録しようとしたら、登録を拒否する。

## 経緯

- mTLS（RFC 8705）の実装方針を決めたブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。そのブランチの記録には、次の合意が書かれていた。
  - 2026-12-06：会話で個別に「案 A（登録を拒否する）」で合意した。dpop_bound_access_tokens と tls_client_certificate_bound_access_tokens の両方を true にした登録は拒否してよい、登録時の拒否のほうがわかりやすい、と言った。
- mTLS の実装を始めたブランチで、この記録をいまの台帳の形（対応とケースの二段）へ移した。合意の節には、実装を始めた会話でその人が言ったことを書き直した。
- 両方を登録しようとした登録の拒否を、動的クライアント登録に実装した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
