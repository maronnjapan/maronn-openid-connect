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
  - "apps/hono/src/oidc-provider/features/revocation/endpoints/revocation/steps/revoke-token.test.ts › revokeToken › should revoke an access token and keep the refresh token of its grant"
  - "apps/hono/src/oidc-provider/features/revocation/endpoints/revocation/steps/revoke-token.test.ts › revokeToken › should revoke a refresh token and the access tokens of its grant only"
  - "apps/hono/src/oidc-provider/features/revocation/endpoints/revocation/steps/revoke-token.test.ts › revokeToken › should refuse a token issued to another client with invalid_grant and keep it"
---

## このページを読む目的

トークンを失効させてから次のリソース要求までに何が変わるかを確認します。

## 判断してほしいこと

リソースへアクセスするたびに期限と失効状態を照合します。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) の中で、revokeToken が所有者を確認し、ストアに失効を反映します。UserInfo と試験用 API は利用のたびに同じストアを参照します。

## したこと

所有者がアクセストークンを失効させると、そのトークンは使えなくなります。更新トークンの失効は、同じ認可から発行したアクセストークンにも反映します。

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

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、既存の OP の処理とテストに沿ってこのケースを記録しました。
