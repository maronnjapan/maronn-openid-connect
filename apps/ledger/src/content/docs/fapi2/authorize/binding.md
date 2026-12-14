---
title: "PAR とコード交換で同じ DPoP 鍵を使う"
description: dpop_jkt と proof のどちらも受け付けます。
status: implemented
prs: [314]
assessment: spec-defined
specs:
  - RFC 9449 §10.1
focus: [ par, decision ]
tests:
  - "apps/hono/src/oidc-provider/features/dpop/steps/bind-pushed-dpop-key.test.ts › bindPushedDpopKey › should bind the code issued for the request_uri to the key of the DPoP proof of the pushed request"
  - "apps/hono/src/oidc-provider/features/dpop/steps/bind-pushed-dpop-key.test.ts › bindPushedDpopKey › should reject a pushed dpop_jkt of another key than the DPoP proof, and store nothing"
---

## このページを読む目的

コードの交換に使える鍵をどこで決めるかを確認します。

## 判断してほしいこと

dpop_jkt と proof のどちらも受け付けます。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) の中で、bindPushedDpopKey が PAR の時点で決めた鍵に認可コードを結び付けます。

## したこと

dpop_jkt と proof のどちらも受け付けます。両方が指す鍵の不一致や、別の鍵によるコード交換を拒否します。

## 根拠

PAR でクライアントがコードを結び付ける鍵を指定できます。

**なぜこの条文を引くか**　認可要求に含まれる鍵を一つに決める処理です。二通りの指定が重なった場合を確認します。

> Both mechanisms MUST be supported by an authorization server that supports PAR and DPoP. If both mechanisms are used at the same time, the authorization server MUST reject the request if the JWK Thumbprint in dpop_jkt does not match the public key in the DPoP header.
>
> — RFC 9449 §10.1

**この条文から決まること**　異なる鍵を指定した場合、片方を優先せず要求を拒否します。

両方があるときに片方を無視する実装では、異なる鍵を区別できません。

## 確かめ方

proof だけを提示してコードを取得し、鍵を替えた場合と同じ鍵で交換した場合を比較します。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、既存の OP の処理とテストに沿ってこのケースを記録しました。
