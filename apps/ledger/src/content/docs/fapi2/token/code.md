---
title: "引き換え済みの認可コードを拒否する"
description: コードを取得すると同時に削除し、最初の交換だけを受け付けます。
status: implemented
prs: [314]
assessment: spec-defined
specs:
  - FAPI 2.0 Security Profile §5.3.2.2
focus: [ exchange, issuance ]
tests:
  - "packages/experimental/src/fapi2/authorization.test.ts › push / authorize / exchangeCode › prevents concurrent redemption, client mix-up, and code replay"
  - "packages/experimental/src/fapi2/authorization.test.ts › push / authorize / exchangeCode › revokes the original, refreshed and refresh tokens after the code is presented again"
---

## このページを読む目的

同時に届いた二つの交換要求をどう扱うかを確認します。

## 判断してほしいこと

コードを取得すると同時に削除し、最初の交換だけを受け付けます。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) のうち、token.ts の exchangeCode で検証済みのコードが消費されます。消費に成功した要求だけが発行へ進みます。

## したこと

コードを取得すると同時に削除し、最初の交換だけを受け付けます。再提示を検出した場合は、同じ認可から更新されたトークンも失効させます。

## 根拠

同じ認可コードで複数の交換処理が始まることがあります。

**なぜこの条文を引くか**　コードを引き換える処理です。二度目の交換に対する応答を確認します。

> shall reject an authorization code (Section 1.3.1 of [@!RFC6749]) if it has been previously used;
>
> — FAPI 2.0 Security Profile §5.3.2.2

**この条文から決まること**　交換が済んだコードは受け付けません。

引用が求めるのは再使用の拒否です。関連するトークンの失効には、通常の OP と同じ方針を使います。

## 確かめ方

並行した交換で一方だけが成功することと、再送後に更新前後のトークンを利用できないことを確かめます。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、引き換え済みの認可コードを拒否するケースを追加しました。関数ごとの理由は `apps/map/changes/fapi2.md` に記録しました。
