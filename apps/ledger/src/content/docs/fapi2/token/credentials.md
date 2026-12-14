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
  - "packages/experimental/src/fapi2/provider.test.ts › createFapi2Provider — FAPI 2.0 OP Final › issues only a sender-constrained access token for client credentials"
  - "packages/experimental/src/fapi2/authorization.test.ts › push / authorize / exchangeCode › rejects grant escalation, password and refresh scope expansion or cross-client use"
---

## このページを読む目的

クライアント自身による利用と、利用者に代わる利用の違いを確認します。

## 判断してほしいこと

認証した機密クライアントだけにアプリケーション用のトークンを発行します。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) のうち、token.ts の clientCredentials は利用者の情報を受け取らず、登録された scope を絞り込みます。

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

クライアントの署名と送信者の証明を付け、応答に利用者用のトークンがないことを確認します。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、利用者のいないクライアントにアクセストークンを発行するケースを追加しました。関数ごとの理由は `apps/map/changes/fapi2.md` に記録しました。
