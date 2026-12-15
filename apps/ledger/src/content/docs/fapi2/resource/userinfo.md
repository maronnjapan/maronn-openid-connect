---
title: "認証した利用者の識別子を UserInfo で返す"
description: openid の認可と送信者の証明を確認してから利用者の sub を返します。
status: implemented
prs: [314]
assessment: spec-defined
specs:
  - OIDC Core 1.0 §5.3.2
focus: [ verification, revoke ]
tests:
  - "apps/hono/src/oidc-provider/endpoints/userinfo/steps/resolve-access-token.test.ts › resolveUserInfoToken › should reject an expired token with invalid_token"
  - "apps/hono/src/oidc-provider/endpoints/userinfo/steps/resolve-access-token.test.ts › resolveUserInfoToken › should reject a token without the openid scope with insufficient_scope"
---

## このページを読む目的

UserInfo と ID トークンが同じ利用者のものかを確認する方法を示します。

## 判断してほしいこと

openid の認可と送信者の証明を確認してから利用者の sub を返します。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) の中で、UserInfo の resolve-access-token で有効期限と openid スコープを確認し、送信者の検証後に属性を返します。

## したこと

openid の認可と送信者の証明を確認してから利用者の sub を返します。同意していない属性はホストアプリから渡さないようにします。

## 根拠

UserInfo を受け取るクライアントは、応答を ID トークンの利用者と照合します。

**なぜこの条文を引くか**　UserInfo の項目を選ぶ箇所です。追加属性を求められないときの応答を確認します。

> The "sub" (subject) Claim MUST always be returned in the UserInfo Response.
>
> — OIDC Core 1.0 §5.3.2

**この条文から決まること**　利用者識別子は省略しません。

氏名やメールアドレスの許可がなくても、クライアントは sub を照合できます。

## 確かめ方

期限切れのトークンと openid の認可を含まないトークンを拒否することを確認します。有効なときは ID トークンと同じ sub が返ることを確認します。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、既存の OP の処理とテストに沿ってこのケースを記録しました。
