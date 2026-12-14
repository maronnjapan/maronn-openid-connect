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
  - "packages/experimental/src/fapi2/authorization.test.ts › push / authorize / exchangeCode › requires matching verifier, redirect and key, including PAR proof without dpop_jkt"
---

## このページを読む目的

コードの交換に使える鍵をどこで決めるかを確認します。

## 判断してほしいこと

dpop_jkt と proof のどちらも受け付けます。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) のうち、authorization.ts の parKey が得た鍵の識別子を、token.ts の exchangeCode が交換時に照合します。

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

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、PAR とコード交換で同じ DPoP 鍵を使うケースを追加しました。関数ごとの理由は `apps/map/changes/fapi2.md` に記録しました。
