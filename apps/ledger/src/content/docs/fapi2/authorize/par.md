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
  - "apps/hono/src/oidc-provider/features/par/resolve-request-uri.test.ts › resolvePushedRequestUri › resolution failures › should report the same error code and description for every failure kind"
  - "apps/hono/src/oidc-provider/features/par/par-request.test.ts › buildPushedAuthorizationResponse › should return the request_uri and the lifetime in seconds"
  - "apps/hono/src/oidc-provider/features/par/par-request.test.ts › rejectForbiddenParParams › should reject a request_uri parameter in the pushed request body"
  - "apps/hono/src/oidc-provider/features/par/endpoints/par/steps/validate-request.test.ts › validatePushedRequest › should enforce HTTPS redirect and response mode requirements before returning a request URI"
  - "apps/hono/src/oidc-provider/features/par/endpoints/par/steps/validate-request.test.ts › validatePushedRequest › PKCE › should reject a confidential client that omits PKCE with invalid_request"
  - "apps/hono/src/oidc-provider/features/par/store.test.ts › InMemoryPushedAuthorizationRequestStore › should allow a pending request to be opened twice but finish only once"
---

## このページを読む目的

ブラウザーを介さずにクライアントを認証しておく理由を確認します。

## 判断してほしいこと

認証した PAR で code、S256 のチャレンジ、登録した redirect_uri を求めます。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) の中で、validatePushedRequest が PAR で認可要求を検査します。認可時は resolvePushedAuthorizationRequest が保存した要求を読み出します。

## したこと

認証した PAR で code、S256 のチャレンジと登録済みの HTTPS の戻り先を求めます。同意前の再訪は有効期限内に限り、最初の完了時に参照値を消費します。

## 根拠

ブラウザーに送る前に、クライアントから認可要求を受け取ります。

**なぜこの条文を引くか**　認可要求を保存する前の検査です。必須の要求と認証の時点を確認します。

> shall require the value of `response_type` described in [@!RFC6749] to be `code`; 1. shall support client-authenticated pushed authorization requests according to [@!RFC9126]; 1. shall reject authorization requests sent without [@!RFC9126]; 1. shall reject pushed authorization requests without client authentication; 1. shall require PKCE [@!RFC7636] with `S256` as the code challenge method; 1. shall require the `redirect_uri` parameter in pushed authorization requests;
>
> — FAPI 2.0 Security Profile §5.3.2.2

**この条文から決まること**　クライアント認証と S256 を省略した要求では認可を始めません。

ブラウザーから渡された値だけで認可を始める経路は用意しません。

## 確かめ方

未登録の戻り先や PKCE の省略を拒否し、同じ参照値で開いた二つの画面のうち一方だけが処理を完了できることを確かめます。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、既存の OP の処理とテストに沿ってこのケースを記録しました。
