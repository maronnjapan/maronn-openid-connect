---
title: "DPoP の束縛と証明書束縛の両方を登録しようとしたとき"
description: dpop_bound_access_tokens と tls_client_certificate_bound_access_tokens の両方を true にしたクライアントの登録に、OP が何をするか。
status: agreed
assessment: needs-choice
specs:
  - RFC 8705 §3.4
  - RFC 9449 §5.2
agreed: { on: 2026-12-06, how: individual, where: chat, timing: before, chose: 案 A（登録を拒否する） }
---

## したこと

まだ実装していません。合意した振る舞いを書いています。

`dpop_bound_access_tokens: true` と `tls_client_certificate_bound_access_tokens: true` の両方を持つクライアントの登録を拒否します。動的クライアント登録（`POST /register`）では、400 の `invalid_client_metadata` を返します。

一つのトークンには一つの束縛だけを付け、どちらに束縛するかはクライアントの登録で決めます。両方を `true` にした登録は、どちらに束縛するかが決まらないので受け付けません。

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

## 確かめ方

- まだ実装していないので、テストはありません。証明書束縛と DPoP の併用を実装する PR で、両方を `true` にした登録を拒否するテストを足します。
- OIDF Conformance Suite の FAPI 2.0 のプランは、クライアントを試験者が前もって登録するので、この登録を検査しません。

## 合意

- 2026-12-06：会話で個別に「案 A（登録を拒否する）」で合意した。dpop_bound_access_tokens と tls_client_certificate_bound_access_tokens の両方を true にした登録は拒否してよい、登録時の拒否のほうがわかりやすい、と言った。

## 経緯

- mTLS（RFC 8705）の実装方針を決めた PR で、この記録を足した。実装はまだ無い。
