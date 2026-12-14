---
title: "更新時に認可の範囲を広げない"
description: 認証したクライアントの更新トークンであることを確認し、元の認可の範囲内でだけ更新します。
status: implemented
prs: [314]
assessment: spec-defined
specs:
  - RFC 6749 §6
  - FAPI 2.0 Security Profile §5.3.2.1
focus: [ exchange, issuance ]
tests:
  - "packages/experimental/src/fapi2/authorization.test.ts › push / authorize / exchangeCode › rejects grant escalation, password and refresh scope expansion or cross-client use"
---

## このページを読む目的

更新時に引き継ぐ認可の範囲と更新トークンの扱いを確認します。

## 判断してほしいこと

認証したクライアントの更新トークンであることを確認し、元の認可の範囲内でだけ更新します。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) のうち、token.ts の refresh で元の認可の範囲が読み出され、再度要求された scope と比較されます。

## したこと

認証したクライアントの更新トークンであることを確認し、元の認可の範囲内でだけ更新します。更新トークン自体はそのまま使います。

## 根拠

クライアントはトークン更新時に scope を指定できます。

**なぜこの条文を引くか**　更新時の scope を検査する箇所です。省略したときの範囲も確認します。

> scope OPTIONAL. The scope of the access request as described by Section 3.3. The requested scope MUST NOT include any scope not originally granted by the resource owner, and if omitted is treated as equal to the scope originally granted by the resource owner.
>
> — RFC 6749 §6

**この条文から決まること**　要求した範囲が元の認可を超えていれば拒否し、省略時には元の範囲を使います。

**なぜこの条文を引くか**　更新トークンを交換のたびに発行する必要があるかを確認します。

> shall not use refresh token rotation except in extraordinary circumstances (see Note 1 below);
>
> — FAPI 2.0 Security Profile §5.3.2.1

**この条文から決まること**　通常の更新で更新トークンを交換しません。

クライアントに追加の scope を登録しても、それだけでは過去の認可範囲を広げられません。

## 確かめ方

追加の属性を要求した場合と、別のクライアントの更新トークンを指定した場合に拒否されることを確かめます。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、更新時に認可の範囲を広げないケースを追加しました。関数ごとの理由は `apps/map/changes/fapi2.md` に記録しました。
