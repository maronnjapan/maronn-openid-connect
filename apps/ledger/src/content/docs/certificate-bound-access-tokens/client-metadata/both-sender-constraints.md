---
title: "DPoP の束縛と証明書束縛の両方を登録しようとしたとき"
description: dpop_bound_access_tokens と tls_client_certificate_bound_access_tokens の両方を true にしたクライアントの登録に、OP が何をするか。
status: implemented
assessment: needs-choice
specs:
  - RFC 8705 §3.4
  - RFC 9449 §5.2
focus: [register, registerError]
tests:
  - 'apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.test.ts › registerMtlsClientMetadata › should refuse a registration with both tls_client_certificate_bound_access_tokens and dpop_bound_access_tokens true, and store nothing'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/validate-mtls-client-metadata.test.ts › registerMtlsClientMetadata › called by itself › should refuse both bindings when dpop_bound_access_tokens true is in %s'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › a client registered for both certificate-bound and DPoP-bound access tokens › should reject a request with a certificate and no DPoP proof'
  - 'apps/hono/src/oidc-provider/features/mtls/steps/bind-client-certificate.test.ts › bindClientCertificate › a client registered for both certificate-bound and DPoP-bound access tokens › should reject a request with a certificate and a DPoP proof'
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A（登録を拒否する） }
prs: [305]
---

## このページを読む目的

DPoP の束縛と証明書束縛の両方を `true` にしたクライアントの登録に、OP が何をするかを決めたページです。
OP は、一つのトークンに一つの束縛だけを付け、どちらに束縛するかをクライアントの登録で決めます。
両方を登録したクライアントは、どちらに束縛するかが決まらないので、その登録の扱いをここで決めています。
どちらの仕様もこの登録を書いていないので、人と合意して決めました。

## 判断してほしいこと

このケースは、実装の前に「案 A（登録を拒否する）」で合意しています。
読み返して、次の点が合意したときの理解と合っているかを確かめてください。

- `dpop_bound_access_tokens` と `tls_client_certificate_bound_access_tokens` の両方を `true` にした登録は、拒否する。

次の点は、合意の節に書いた言葉には無く、実装で決めたことです。
この扱いでよいかも確かめてください。

- 動的クライアント登録の拒否は、400 の `invalid_client_metadata` で返す。
- 登録を拒否するのは、動的クライアント登録だけにする。設定やデータベースに直接書いたクライアントは、登録の時点では検査しない。そのクライアントのトークンリクエストは、トークンエンドポイントが拒否する。

## いま見ているところ

図の「動的クライアント登録」の分かれ道と、その先の「400 invalid_client_metadata を返す」です。
[方針 4](../) の `registerMtlsClientMetadata()` は、登録するメタデータの値の形を確かめた後、`tls_client_certificate_bound_access_tokens` と `dpop_bound_access_tokens` の両方が `true` でないことを確かめます。
両方が `true` なら、拒否のレスポンスを返し、登録は保存されません。
このケースは、その 2 つ目の確認を決めた検討です。

## したこと

`dpop_bound_access_tokens: true` と `tls_client_certificate_bound_access_tokens: true` の両方を持つクライアントの登録を拒否します。動的クライアント登録（`POST /register`）では、400 の `invalid_client_metadata` を返します。

一つのトークンには一つの束縛だけを付け、どちらに束縛するかはクライアントの登録で決めます。両方を `true` にした登録は、どちらに束縛するかが決まらないので受け付けません。

登録を拒否するのは、動的クライアント登録だけです。設定やデータベースに直接書いたクライアント（`RegisteredClient` の `tlsClientCertificateBoundAccessTokens` と `dpopBoundAccessTokens` の両方が `true`）は、登録の時点では検査しません。dpop の機能も有効にした OP では、そのクライアントのトークンリクエストは、DPoP proof があれば証明書束縛の検査が（`invalid_request`）、無ければ DPoP の束縛の検査が（`invalid_dpop_proof`）拒否するので、トークンは発行されません。`RegisteredClient` の説明に、両方を `true` にしないことを書いています。

## 根拠

実装しているのは、動的クライアント登録が受け取った、2 つの束縛のメタデータの確認です。
これを決めるには、2 つのメタデータを定めるそれぞれの仕様が、両方を `true` にした登録をどう扱うとしているかを確かめる必要がありました。

**なぜこの条文を引くか**：まず、証明書束縛のメタデータの定めを確かめます。
定めるのは、RFC 8705 §3.4 です。

> tls_client_certificate_bound_access_tokens
>    OPTIONAL.  Boolean value used to indicate the client's intention
>    to use mutual-TLS client certificate-bound access tokens.  If
>    omitted, the default value is "false".
>
> — RFC 8705 §3.4

**この条文から決まること**：このメタデータは、証明書束縛のトークンを使うという、クライアントの意思を表す真偽値です。
DPoP の束縛と一緒に登録したときの扱いは、書かれていません。

**なぜこの条文を引くか**：次に、DPoP の束縛のメタデータの定めを確かめます。
定めるのは、RFC 9449 §5.2 です。

> dpop_bound_access_tokens:  A boolean value specifying whether the
>    client always uses DPoP for token requests.  If omitted, the
>    default value is false.
>
> — RFC 9449 §5.2

**この条文から決まること**：このメタデータは、クライアントがトークンリクエストで常に DPoP を使うかどうかを表す真偽値です。
証明書束縛と一緒に登録したときの扱いは、こちらにも書かれていません。

二つのメタデータは別々の仕様が定めていて、両方を `true` にした登録の扱いは、どちらの仕様も書いていません。
そのため、選ぶ余地があります。

## 比べた案

- **案 A（推奨）**：登録を拒否する。トークンの束縛が一つに決まり、トークンエンドポイントと UserInfo の判定が単純になる。両方に束縛したいクライアントは登録できない。
- **案 B**：登録を受け付け、証明書と DPoP の鍵の両方に束縛する。両方を求めるクライアントに応えられる。`cnf` に二つの確認を持つトークンと、その `token_type`、保護リソースでの確かめ方を決める必要がある。FAPI 2.0 は一方だけを求める。
- **案 C**：登録を受け付け、トークンリクエストで提示されたほうに束縛する。登録の誤りを受け入れられるが、同じクライアントのトークンの束縛がリクエストごとに変わる。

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
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、この記録を実装方針「証明書束縛を使うかを、クライアントの登録で決める」の下へ移し、読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、比べた案、合意は変えていない。
