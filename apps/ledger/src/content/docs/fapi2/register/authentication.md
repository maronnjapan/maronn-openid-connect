---
title: "クライアントの認証に使う情報を照合する"
description: 前段が検証した証明書の DN または登録した公開鍵の署名で認証します。
status: implemented
prs: [314]
assessment: spec-defined
specs:
  - FAPI 2.0 Security Profile §5.3.2.1
focus: [ registration, auth ]
tests:
  - "packages/experimental/src/fapi2/authenticate.test.ts › authenticate / verifyProof / protectedRecord › ignores untrusted certificate headers, checks DN, separates methods and pins the leaf hash"
  - "packages/experimental/src/fapi2/authenticate.test.ts › authenticate / verifyProof / protectedRecord › requires issuer string, subject, times, non-replayed jti, correct purpose and registered asymmetric key"
---

## このページを読む目的

クライアントの身元を、どの情報と照合するかを確認します。

## 判断してほしいこと

前段が検証した証明書の DN または登録した公開鍵の署名で認証します。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) のうち、authenticate.ts の verifiedClient が登録した認証方法を選びます。認証済みのクライアントだけが PAR やトークン発行へ進みます。

## したこと

前段が検証した証明書の DN または登録した公開鍵の署名で認証します。アサーションの宛先は issuer の文字列に限ります。

## 根拠

PAR とトークン発行などで、登録したクライアントを識別します。

**なぜこの条文を引くか**　認証方法を選ぶ部分です。クライアントごとに許す認証方法を確認します。

> shall authenticate clients using one of the following methods: - MTLS as specified in Section 2 of [@!RFC8705], or - `private_key_jwt` as specified in Section 9 of [@!OIDC];
>
> — FAPI 2.0 Security Profile §5.3.2.1

**この条文から決まること**　証明書を使う認証と署名を使う認証に限ります。

**なぜこの条文を引くか**　署名を確認した後の宛先を照合します。

> shall only accept its issuer identifier value (as defined in [@RFC8414]) as a string in the `aud` claim received in client authentication assertions;
>
> — FAPI 2.0 Security Profile §5.3.2.1

**この条文から決まること**　issuer を含む配列でも拒否します。

発行先 URL を宛先にする設定が必要なクライアントには、専用 issuer の登録を流用できません。

## 確かめ方

検証済み証明書を渡さずヘッダーだけを渡した要求、異なる DN、配列の宛先、再送したアサーションを拒否することを調べます。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、クライアントの認証に使う情報を照合するケースを追加しました。関数ごとの理由は `apps/map/changes/fapi2.md` に記録しました。
