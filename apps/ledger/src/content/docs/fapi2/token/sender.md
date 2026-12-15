---
title: "送信者の証明がなければトークンを発行しない"
description: すべての発行経路で検証済み証明書か DPoP proof を確認します。
status: implemented
prs: [314]
assessment: spec-defined
specs:
  - FAPI 2.0 Security Profile §5.3.2.1
focus: [ exchange, issuance ]
tests:
  - "apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.test.ts › requireSenderConstraint › when only sender-constrained access tokens are issued › should reject a token request that binds its tokens to nothing as invalid_request, and leave the code unused"
  - "apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.test.ts › requireSenderConstraint › when only sender-constrained access tokens are issued › should issue a DPoP-bound access token to a request with a DPoP proof"
  - "apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.test.ts › requireSenderConstraint › when only sender-constrained access tokens are issued › should issue a certificate-bound access token to a client registered for certificate-bound access tokens"
---

## このページを読む目的

クライアント認証とトークンの利用者の照合を分けて確認します。

## 判断してほしいこと

すべての発行経路で検証済み証明書か DPoP proof を確認します。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) の中で、requireSenderConstraint を各グラントの処理に進む前に呼びます。

## したこと

すべての発行経路で検証済み証明書か DPoP proof を確認します。証明書は DER のハッシュ、DPoP は公開鍵の thumbprint をトークンとともに保存します。

## 根拠

クライアントを認証できても、選択した送信者制約に必要な情報がない場合があります。

**なぜこの条文を引くか**　発行前に証明を選ぶ箇所です。認証方式だけで利用を許してよいかを確認します。

> shall only issue sender-constrained access tokens; 1. shall use one of the following methods for sender-constrained access tokens: - MTLS as described in [@!RFC8705], - DPoP as described in [@!RFC9449];
>
> — FAPI 2.0 Security Profile §5.3.2.1

**この条文から決まること**　どちらにも結び付けられないトークンを発行しません。

認証用の公開鍵の署名だけでは、トークン利用時の送信者を確認できません。

## 確かめ方

認証用の署名だけを提示して証明書を省いた場合と、DPoP proof を付けなかった場合を確かめます。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、既存の OP の処理とテストに沿ってこのケースを記録しました。
