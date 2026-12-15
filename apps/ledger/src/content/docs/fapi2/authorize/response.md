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
  - "apps/hono/src/oidc-provider/features/jarm/response-jwt.test.ts › createJarmResponseJwt › Signature › should produce a compact JWS that verifies with the signing key public half"
  - "apps/hono/src/oidc-provider/features/jarm/request-mode.test.ts › resolveJarmResponseMode › JARM modes › should resolve the shorthand response_mode=jwt to the query.jwt JARM mode"
  - "apps/hono/src/oidc-provider/features/jarm/response-mode.test.ts › jarmResponseMode › should use the configured ES256 key for denial and preserve the registered query"
  - "apps/hono/src/oidc-provider/features/par/steps/resolve-pushed-request.test.ts › resolvePushedAuthorizationRequest › should sign a missing PAR error only for a registered HTTPS callback when JARM is required"
---

## このページを読む目的

同意が得られなかった場合にも、結果をどのように検証できるかを確認します。

## 判断してほしいこと

JARM を必須にすると、成功時のコードも拒否時のエラーも署名された response に入ります。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) の中で、jarmResponseMode で認可結果に署名します。PAR の展開に失敗しても、登録先が確定した場合は authorizationErrorOutcome で同じ応答形式を使います。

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

拒否時の署名と登録済みのクエリを調べます。PAR がないときも、登録した HTTPS の宛先だけに署名したエラーを返すことを確かめます。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、既存の OP の処理とテストに沿ってこのケースを記録しました。
