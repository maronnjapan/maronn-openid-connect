---
title: "JWT で返す照会結果に署名する"
description: JWT を要求された照会では、照会したクライアントを宛先にして署名します。
status: implemented
prs: [314]
assessment: spec-defined
specs:
  - FAPI 2.0 Message Signing §5.5.1
focus: [ verification, revoke ]
tests:
  - "apps/hono/src/oidc-provider/features/jwt-introspection-response/response-jwt.test.ts › createIntrospectionResponseJwt › Signature › should produce a compact JWS whose signature verifies with the public key"
  - "apps/hono/src/oidc-provider/features/jwt-introspection-response/audience.test.ts › restrictIntrospectionResponseToCaller › Responses withheld from the caller (RFC 9701 §5 MUST NOT) › should replace the response with active false only for a caller that is neither issuee nor audience"
  - "apps/hono/src/oidc-provider/features/jwt-introspection-response/accept.test.ts › acceptsIntrospectionJwt › Explicit media type (RFC 9701 §4) › should return true for the exact media type"
  - "apps/hono/src/oidc-provider/features/jwt-introspection-response/steps/sign-response.test.ts › signIntrospectionResponse › should sign an inactive response with the configured ES256 key without leaking claims"
---

## このページを読む目的

失効後に照会した場合も署名を検証できるかを確認します。

## 判断してほしいこと

JWT を要求された照会では、照会したクライアントを宛先にして署名します。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) の中で、signIntrospectionResponse が認証された呼び出し元に見せてよい情報を選んで署名します。

## したこと

JWT を要求された照会では、照会したクライアントを宛先にして署名します。失効後はトークンの詳細を取り除いてから署名します。

## 根拠

リソースサーバーは受け取ったトークンの有効性を OP に照会します。

**なぜこの条文を引くか**　照会に返す JWT を作る箇所です。応答に署名が要る条件を調べます。

> Authorization servers implementing FAPI2 introspection response signing  1. shall sign introspection responses that are issued in JWT format according to [@!RFC9701]
>
> — FAPI 2.0 Message Signing §5.5.1

**この条文から決まること**　有効性の判定によらず、JWT で返すときは署名します。

失効したトークンの照会でも active が偽であることを署名で確認できます。

## 確かめ方

失効の前後で署名、宛先、active の値を確かめ、失効後には利用者識別子がないことを確認します。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、既存の OP の処理とテストに沿ってこのケースを記録しました。
