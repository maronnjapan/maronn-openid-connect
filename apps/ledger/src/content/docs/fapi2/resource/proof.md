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
  - "packages/experimental/src/fapi2/authenticate.test.ts › authenticate / verifyProof / protectedRecord › rejects wrong ath, wrong key, Bearer downgrade, replay and expired access at UserInfo"
  - "packages/experimental/src/fapi2/authenticate.test.ts › authenticate / verifyProof / protectedRecord › fails closed without blaming the client when the replay store is unavailable"
---

## このページを読む目的

送信者が同じ場合でも、別のトークン向けの proof を区別できるかを確認します。

## 判断してほしいこと

利用時の proof に含まれる ath と、提示されたトークンから計算した値を比較します。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) のうち、authenticate.ts の verifiedProof が実際に提示されたトークンを受け取り、署名の中の ath と照合します。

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

ath がない場合、別の鍵の場合、再送、期限切れと、記録先の障害を調べます。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、DPoP の署名に含まれるアクセストークンのハッシュを照合するケースを追加しました。関数ごとの理由は `apps/map/changes/fapi2.md` に記録しました。
