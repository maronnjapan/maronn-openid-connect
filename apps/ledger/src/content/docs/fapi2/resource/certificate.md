---
title: "送信者が提示した証明書と発行時の証明書を照合する"
description: 信頼した前段から受け取ったリーフ証明書と発行時の証明書のハッシュを照合します。
status: implemented
prs: [314]
assessment: spec-defined
specs:
  - RFC 8705 §3
focus: [ verification, revoke ]
tests:
  - "apps/hono/src/oidc-provider/features/mtls/steps/verify-certificate-bound-access-token.test.ts › verifyCertificateBoundUserInfoAccess › should reject a certificate-bound token presented with %s with 401 invalid_token"
  - "apps/hono/src/oidc-provider/features/mtls/steps/verify-certificate-bound-access-token.test.ts › verifyCertificateBoundUserInfoAccess › called by itself › should accept the certificate the token is bound to"
---

## このページを読む目的

証明書を更新するときに、古いトークンを使い続けられるかを確認します。

## 判断してほしいこと

信頼した前段から受け取ったリーフ証明書と発行時の証明書のハッシュを照合します。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) の中で、verifyCertificateBoundUserInfoAccess が保存したハッシュと今回のリーフ証明書のハッシュを照合します。

## したこと

信頼した前段から受け取ったリーフ証明書と発行時の証明書のハッシュを照合します。DN の一致だけでは通しません。

## 根拠

同じ DN の証明書でも、発行時に利用したリーフ証明書と異なることがあります。

**なぜこの条文を引くか**　保護されたリソースへの要求を検証する箇所です。照合する値と失敗時の応答を調べます。

> The protected resource MUST obtain, from its TLS implementation layer, the client certificate used for mutual TLS and MUST verify that the certificate matches the certificate associated with the access token. If they do not match, the resource access attempt MUST be rejected with an error, per [RFC6750], using an HTTP 401 status code and the "invalid_token" error code.
>
> — RFC 8705 §3

**この条文から決まること**　発行時の証明書と一致しなければ 401 と invalid_token を返します。

DN を変えずに証明書を更新した場合も、新しい証明書に対応するトークンが必要です。

## 確かめ方

証明書がない場合や異なる証明書を提示した場合は拒否し、発行時と同じ証明書を提示した場合に通ることを確かめます。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、既存の OP の処理とテストに沿ってこのケースを記録しました。
