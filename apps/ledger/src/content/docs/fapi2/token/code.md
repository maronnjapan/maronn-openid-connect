---
title: "引き換え済みの認可コードを拒否する"
description: 検証したコードを使用済みにし、二度目の交換を拒否します。
status: implemented
prs: [314]
assessment: spec-defined
specs:
  - FAPI 2.0 Security Profile §5.3.2.2
focus: [ exchange, issuance ]
tests:
  - "apps/hono/src/oidc-provider/endpoints/token/steps/validate-authorization-code-grant.test.ts › validateAuthorizationCodeGrant › Rejected codes › should reject a used code with invalid_grant and revoke the tokens of its grant only"
  - "apps/hono/src/oidc-provider/endpoints/token/steps/validate-authorization-code-grant.test.ts › validateAuthorizationCodeGrant › Rejected codes › should reject a code_verifier that does not match the code_challenge with invalid_grant"
---

## このページを読む目的

使用済みの認可コードをどう扱うかを確認します。

## 判断してほしいこと

検証したコードを使用済みにし、二度目の交換を拒否します。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) の中で、validateAuthorizationCodeGrant が使用済みのコードを検出します。未使用の場合は戻り先や PKCE を検証してからコードを消費します。

## したこと

使用済みのコードを再び提示されたときは、その認可から発行したトークンを失効させ、invalid_grant を返します。

## 根拠

同じ認可コードで複数の交換処理が始まることがあります。

**なぜこの条文を引くか**　コードを引き換える処理です。二度目の交換に対する応答を確認します。

> shall reject an authorization code (Section 1.3.1 of [@!RFC6749]) if it has been previously used;
>
> — FAPI 2.0 Security Profile §5.3.2.2

**この条文から決まること**　交換が済んだコードは受け付けません。

引用が求めるのは再使用の拒否です。関連するトークンの失効には、通常の OP と同じ方針を使います。

## 確かめ方

再提示したコードに対して invalid_grant を返し、関係のない認可のトークンは有効なままであることを確かめます。誤った code_verifier も拒否します。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、既存の OP の処理とテストに沿ってこのケースを記録しました。
