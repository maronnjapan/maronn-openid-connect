---
title: "使用済みの認可コードを拒否し、発行済みのトークンを失効させる"
description: 使用済みの認可コードが再び届いたときの振る舞いを、台帳の最初の記録として残した対応の、全体と実装のしかた。
status: implemented
started: 2026-12-05
prs: [293]
---

## したこと

使用済みの認可コードでトークンリクエストが届いたら拒否し、ストアが対応していれば、その認可コードで発行したトークンを失効させます。この振る舞いは台帳を始める前から実装していたもので、台帳を始めた PR で、最初の記録として載せました。実装は変えていません。

## 背景

台帳を始めるときに、選ぶ余地があるケースの最初の例として、この振る舞いを選びました。RFC 6749 §4.1.2 は、拒否を MUST で、発行済みのトークンの失効を SHOULD で定めています。失効をどこまで必須にするかに、選ぶ余地があります。

## 実装の計画

実装は台帳より前からあり、この対応では変えません。後から辿れるように、いまの実装を書きます。

1. **使用済みの認可コードを見分ける。** ストアは、使った認可コードを消さずに、使用済みとして残します。core の `consumeAuthorizationCode()` が、新しいトークンを発行する前にリゾルバの `revokeAuthorizationCode()` を呼び、リゾルバはレコードの `used` を `true` にします。レコードを削除する実装では、再び届いた認可コードが「見つからない」になり、再利用だと見分けられないからです。
2. **拒否し、失効させる。** core の `validateAuthorizationCodeUnused()` が、使用済みの認可コードに `invalid_grant` を投げます。投げる前に、リゾルバに `revokeTokensByGrantId()` があれば、同じグラント ID で発行したアクセストークンとリフレッシュトークンを失効させます。`revokeTokensByGrantId()` はリゾルバの任意のメソッドで、無ければ拒否だけをします。
3. **エンドポイントから呼ぶ。** Hono と Next.js のトークンエンドポイントの `validateAuthorizationCodeGrant()` が、認可コードをストアから取得した直後に `validateAuthorizationCodeUnused()` を呼びます。CLI が生成する OP のリゾルバは `revokeTokensByGrantId()` を実装しているので、生成した OP は失効まで行います。
4. **失効をどこまで必須にするかは、まだ決めていない。** いまのままにするか、失効を必須にするか、失効をやめるかを、ケース [認可コードが 2 回使われたとき](./authorization-code-used-twice/) で比べています。合意するまでは、いまの実装を変えません。

## 実装

実装は台帳より前からあり、この対応では変えていません。いまのコードは、次の場所にあります。

- 使用済みの認可コードの拒否と失効：`packages/core/src/authorization-code-grant.ts` の `validateAuthorizationCodeUnused()`。
- 認可コードを使用済みにする：`packages/core/src/authorization-code-grant.ts` の `consumeAuthorizationCode()`。
- リゾルバの約束：`packages/core/src/token-request.ts` の `AuthorizationCodeResolver` が、`revokeAuthorizationCode` と、任意の `revokeTokensByGrantId` を定めます。
- エンドポイントからの呼び出し：`apps/hono/src/oidc-provider/endpoints/token/steps/validate-authorization-code-grant.ts` の `validateAuthorizationCodeGrant()`。Next.js は `apps/nextjs/src/app/_oidc-provider/endpoints/token/steps/validate-authorization-code-grant.ts` の同じ関数です。
- 生成する OP のリゾルバ：`apps/hono/src/oidc-provider/resolvers.ts` が、`revokeAuthorizationCode` と `revokeTokensByGrantId` を実装します。

## 合意

人の確認はまだです。選ぶ余地があるケースは、まだ合意していません。

## 経緯

- 台帳を始めた PR #293 で、台帳より前から実装していた振る舞いを、ケース「認可コードが 2 回使われたとき」として載せた。
- 台帳を対応とケースの二段にした PR #296 で、この記録を、いまのコードから書き起こした。ケースの記録は、`token/` からこの対応の下へ移した。実装は変えていない。
- 台帳をドキュメントのサイトから別のアプリ（`apps/ledger`）に切り出した PR #297 で、この記録を台帳のアプリへ移した。実装は変えていない。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
