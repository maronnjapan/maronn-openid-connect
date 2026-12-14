---
title: "承認と拒否の両方で認可応答に署名する"
description: JARM を必須にすると、成功時のコードも拒否時のエラーも署名された response に入ります。
status: implemented
prs: [314]
assessment: spec-defined
specs:
  - FAPI 2.0 Message Signing §5.4.1
focus: [ par, decision ]
tests:
  - "packages/experimental/src/fapi2/authorization.test.ts › push / authorize / exchangeCode › permits a second visit before the final decision and signs denial without leaking parameters"
  - "packages/experimental/src/fapi2/authorization.test.ts › push / authorize / exchangeCode › rejects unsigned, tampered, expired and misdirected JAR and JARM downgrades"
---

## このページを読む目的

同意が得られなかった場合にも、結果をどのように検証できるかを確認します。

## 判断してほしいこと

JARM を必須にすると、成功時のコードも拒否時のエラーも署名された response に入ります。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) のうち、authorization.ts の redirect にコードかエラーのどちらかが渡され、登録に応じて署名されます。

## したこと

JARM を必須にすると、成功時のコードも拒否時のエラーも署名された response に入ります。署名なしの応答への変更は受け付けません。

## 根拠

クライアントが署名を要求している場合の応答を作ります。

**なぜこの条文を引くか**　認可結果を返す部分です。応答の署名が必要な場合を確認します。

> Authorization servers implementing FAPI2 authorization response signing  1. shall support, require use of, and issue signed authorization responses via JWT Secured Authorization Response Mode for OAuth 2.0 [@!JARM].
>
> — FAPI 2.0 Message Signing §5.4.1

**この条文から決まること**　応答署名を有効にしたときは署名を省略しません。

拒否のときだけ平文で返す経路があると、クライアントがその応答を検証できません。

## 確かめ方

拒否時の署名を OP の公開鍵で検証し、エラーと state が JWT の中だけにあることを確かめます。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、承認と拒否の両方で認可応答に署名するケースを追加しました。関数ごとの理由は `apps/map/changes/fapi2.md` に記録しました。
