---
title: "利用者の認証結果を署名して返す"
description: OP の鍵で ID トークンに署名し、要求で受け取った nonce を反映します。
status: implemented
prs: [314]
assessment: spec-defined
specs:
  - OIDC Core 1.0 §2
  - FAPI 2.0 Security Profile §5.3.2.2
focus: [ exchange, issuance ]
tests:
  - "packages/experimental/src/fapi2/provider.test.ts › createFapi2Provider — FAPI 2.0 OP Final › returns only the authorized subject and signs active and inactive introspection responses"
---

## このページを読む目的

クライアントが認証結果を照合するために必要な値を確認します。

## 判断してほしいこと

OP の鍵で ID トークンに署名し、要求で受け取った nonce を反映します。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) のうち、token.ts の idToken が認可コードに保存した利用者情報と nonce から署名する値を組み立てます。

## したこと

OP の鍵で ID トークンに署名し、要求で受け取った nonce を反映します。

## 根拠

openid を含む認可コードを交換すると ID トークンが発行されます。

**なぜこの条文を引くか**　ID トークンを組み立てた後の署名処理です。署名を省ける条件がこの OP にあるかを確認します。

> ID Tokens MUST be signed using JWS [JWS] and optionally both signed and then encrypted using JWS [JWS] and JWE [JWE] respectively, thereby providing authentication, integrity, non-repudiation, and optionally, confidentiality, per Section 16.14. If the ID Token is encrypted, it MUST be signed then encrypted, with the result being a Nested JWT, as defined in [JWT]. ID Tokens MUST NOT use "none" as the "alg" value unless the Response Type used returns no ID Token from the Authorization Endpoint (such as when using the Authorization Code Flow) and the Client explicitly requested the use of "none" at Registration time.
>
> — OIDC Core 1.0 §2

**この条文から決まること**　この OP は署名なしの登録を受け付けないため、ID トークンに署名します。

**なぜこの条文を引くか**　クライアントから受けた nonce の長さを確認します。

> if supporting [@!OIDC], shall support nonce parameter values up to 64 characters in length, may reject nonce values longer than 64 characters.
>
> — FAPI 2.0 Security Profile §5.3.2.2

**この条文から決まること**　64文字の nonce を切り詰めません。

このため、受け取った nonce を保持したまま署名を検証できる形で返します。

## 確かめ方

公開鍵で署名を検証し、要求した64文字の nonce と利用者の識別子を照合します。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、利用者の認証結果を署名して返すケースを追加しました。関数ごとの理由は `apps/map/changes/fapi2.md` に記録しました。
