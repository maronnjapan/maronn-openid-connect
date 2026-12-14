---
title: "DPoP の署名に含まれるアクセストークンのハッシュを照合する"
description: 利用時の proof に含まれる ath と、提示されたトークンから計算した値を比較します。
status: implemented
prs: [314]
assessment: spec-defined
specs:
  - RFC 9449 §7
focus: [ verification, revoke ]
tests:
  - "apps/hono/src/oidc-provider/features/dpop/proof.test.ts › verifyDpopRequestProof › should check the ath of the access token sent with the proof"
  - "apps/hono/src/oidc-provider/features/dpop/proof.test.ts › verifyDpopRequestProof › should not remember the jti of a proof whose ath is not the hash of the access token"
---

## このページを読む目的

送信者が同じ場合でも、別のトークン向けの proof を区別できるかを確認します。

## 判断してほしいこと

利用時の proof に含まれる ath と、提示されたトークンから計算した値を比較します。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) の中で、verifyDpopRequestProof が要求先とメソッド、署名、トークンのハッシュを検証し、再使用を検出します。

## したこと

利用時の proof に含まれる ath と、提示されたトークンから計算した値を比較します。鍵と対象 URL も調べ、使用を記録できたときだけ先に進みます。

## 根拠

DPoP に同じ鍵を使うトークンが複数ある場合でも、要求ごとにどのトークンを提示したかを判別します。

**なぜこの条文を引くか**　リソースを呼び出すときの proof を検査する部分です。提示したトークンとの対応を確認します。

> Requests to DPoP-protected resources MUST include both a DPoP proof as per Section 4 and the access token as described in Section 7.1. The DPoP proof MUST include the ath claim with a valid hash of the associated access token.
>
> — RFC 9449 §7

**この条文から決まること**　鍵が一致してもハッシュが異なる場合は拒否します。

要求先の URL と鍵が同じでも、別のトークンに添えて proof を使うことはできません。

## 確かめ方

提示されたアクセストークンと ath が一致しない proof を拒否し、不正な proof の識別子が使用済みにならないことを確かめます。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、既存の OP の処理とテストに沿ってこのケースを記録しました。
