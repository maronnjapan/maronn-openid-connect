---
title: "利用者のいないクライアントにアクセストークンを発行する"
description: 認証した機密クライアントだけにアプリケーション用のトークンを発行します。
status: implemented
prs: [314]
assessment: spec-defined
specs:
  - RFC 6749 §4.4
focus: [ exchange, issuance ]
tests:
  - "apps/hono/src/oidc-provider/features/client-credentials/steps/dispatch-client-credentials.test.ts › issueClientCredentialsToken › Client › should reject a client that did not register the grant with unauthorized_client"
  - "apps/hono/src/oidc-provider/features/client-credentials/steps/dispatch-client-credentials.test.ts › issueClientCredentialsToken › Scope › should reject openid with invalid_scope even when the client registered it"
  - "apps/hono/src/oidc-provider/features/client-credentials/steps/dispatch-client-credentials.test.ts › issueClientCredentialsToken › Audience › should issue the token for an allowed audience only"
---

## このページを読む目的

クライアント自身による利用と、利用者に代わる利用の違いを確認します。

## 判断してほしいこと

認証した機密クライアントだけにアプリケーション用のトークンを発行します。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) の中で、issueClientCredentialsToken がアプリケーションに認めた権限でトークンを発行します。

## したこと

認証した機密クライアントだけにアプリケーション用のトークンを発行します。利用者の ID トークンや更新トークンを含めません。

## 根拠

Client Credentials では利用者のログインと同意の画面を通りません。

**なぜこの条文を引くか**　利用者の代わりにクライアント自身を認証する部分です。対象のクライアントを確認します。

> The client credentials grant type MUST only be used by confidential clients.
>
> — RFC 6749 §4.4

**この条文から決まること**　機密クライアントに限ってこの方式を受け付けます。

クライアント ID だけを持つ公開クライアントには、この種類の許可を与えられません。

## 確かめ方

グラントが未登録の要求や openid を含む要求を拒否し、許可された宛先だけに発行することを確かめます。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、既存の OP の処理とテストに沿ってこのケースを記録しました。
