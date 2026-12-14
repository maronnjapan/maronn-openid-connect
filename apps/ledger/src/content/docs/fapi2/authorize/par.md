---
title: "認証した PAR の値だけから認可を始める"
description: 認証した PAR で code、S256 のチャレンジ、登録した redirect_uri を求めます。
status: implemented
prs: [314]
assessment: spec-defined
specs:
  - FAPI 2.0 Security Profile §5.3.2.2
focus: [ par, decision ]
tests:
  - "packages/experimental/src/fapi2/authorization.test.ts › push / authorize / exchangeCode › requires authenticated PAR, exact redirect URI, code and S256, and rejects duplicate fields"
---

## このページを読む目的

ブラウザーを介さずにクライアントを認証しておく理由を確認します。

## 判断してほしいこと

認証した PAR で code、S256 のチャレンジ、登録した redirect_uri を求めます。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) のうち、authorization.ts の push が要求を検査し、認可に使う値を保存します。

## したこと

認証した PAR で code、S256 のチャレンジ、登録した redirect_uri を求めます。ブラウザーから追加したパラメーターで保存した要求を変更できません。

## 根拠

ブラウザーに送る前に、クライアントから認可要求を受け取ります。

**なぜこの条文を引くか**　認可要求を保存する前の検査です。必須の要求と認証の時点を確認します。

> shall require the value of `response_type` described in [@!RFC6749] to be `code`; 1. shall support client-authenticated pushed authorization requests according to [@!RFC9126]; 1. shall reject authorization requests sent without [@!RFC9126]; 1. shall reject pushed authorization requests without client authentication; 1. shall require PKCE [@!RFC7636] with `S256` as the code challenge method; 1. shall require the `redirect_uri` parameter in pushed authorization requests;
>
> — FAPI 2.0 Security Profile §5.3.2.2

**この条文から決まること**　クライアント認証と S256 を省略した要求では認可を始めません。

ブラウザーから渡された値だけで認可を始める経路は用意しません。

## 確かめ方

認証のない要求、直接送った要求、plain を使う要求、未登録の宛先を拒否することを確かめます。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、認証した PAR の値だけから認可を始めるケースを追加しました。関数ごとの理由は `apps/map/changes/fapi2.md` に記録しました。
