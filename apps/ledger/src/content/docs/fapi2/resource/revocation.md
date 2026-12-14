---
title: "失効したトークンによるリソース利用を拒否する"
description: リソースへアクセスするたびに期限と失効状態を照合します。
status: implemented
prs: [314]
assessment: spec-defined
specs:
  - FAPI 2.0 Security Profile §5.3.4
focus: [ verification, revoke ]
tests:
  - "packages/experimental/src/fapi2/authenticate.test.ts › authenticate / verifyProof / protectedRecord › ignores untrusted certificate headers, checks DN, separates methods and pins the leaf hash"
  - "packages/experimental/src/fapi2/authorization.test.ts › push / authorize / exchangeCode › revokes the original, refreshed and refresh tokens after the code is presented again"
---

## このページを読む目的

トークンを失効させてから次のリソース要求までに何が変わるかを確認します。

## 判断してほしいこと

リソースへアクセスするたびに期限と失効状態を照合します。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) のうち、token.ts の revoke で削除した記録は、resource.ts の protectedRecord で再取得できなくなります。

## したこと

リソースへアクセスするたびに期限と失効状態を照合します。所有者が更新トークンを失効させると関連する認可も無効になります。

## 根拠

リソースへの要求はトークンの有効期限が来る前でも拒否すべき場合があります。

**なぜこの条文を引くか**　トークンを保存先から取得して権限を確認する箇所です。期限の照合だけで足りるかを確認します。

> shall verify the validity, integrity, expiration and revocation status of access tokens; 1. shall verify that the authorization represented by the access token is sufficient for the requested resource access and otherwise return errors as in Section 3.1 of [@!RFC6750]; and
>
> — FAPI 2.0 Security Profile §5.3.4

**この条文から決まること**　失効状態を含めて利用の可否を判断します。

署名や発行時刻の情報だけを使う方法では、期限内に失効したトークンを拒否できません。

## 確かめ方

別クライアントによる失効要求では利用できる状態が保たれ、所有者の失効要求後は拒否されることを調べます。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、失効したトークンによるリソース利用を拒否するケースを追加しました。関数ごとの理由は `apps/map/changes/fapi2.md` に記録しました。
