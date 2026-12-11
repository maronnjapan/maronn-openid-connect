---
title: 認可コードが 2 回使われたとき
description: 使用済みの認可コードでトークンリクエストが届いたときに、OP が何をするか。
status: proposed
assessment: needs-choice
specs:
  - RFC 6749 §4.1.2
tests:
  - 'packages/core/src/token-request.test.ts › validateAuthorizationCodeUnused › Code reuse: token revocation (OP-OAuth-2nd-Revokes) › should call revokeTokensByGrantId with the grantId of the reused code'
  - 'packages/core/src/token-request.test.ts › validateAuthorizationCodeUnused › Code reuse: token revocation (OP-OAuth-2nd-Revokes) › should still throw invalid_grant after revoking tokens'
  - 'packages/core/src/token-request.test.ts › validateAuthorizationCodeUnused › Code reuse: token revocation (OP-OAuth-2nd-Revokes) › should still reject a reused code when the resolver does not implement revokeTokensByGrantId'
conformance:
  - oidcc-codereuse
  - oidcc-codereuse-30seconds
---

## したこと

まだ合意していません。いまの実装を、次の提案（比べた案の案 A）として載せています。

トークンリクエストを `invalid_grant` で拒否します。ストアが `revokeTokensByGrantId` を実装していれば、拒否する前に、その認可コードと同じグラント ID で発行したアクセストークンとリフレッシュトークンを失効させます。実装していなければ、拒否だけをします。

使用済みを見分けるために、ストアは使った認可コードを消さずに「使用済み」として残します（`revokeAuthorizationCode`）。

## 根拠

> If an authorization code is used more than once, the authorization
> server MUST deny the request and SHOULD revoke (when possible) all
> tokens previously issued based on that authorization code.
>
> — RFC 6749 §4.1.2

拒否は MUST なので選ぶ余地がありません。失効は SHOULD で「可能なとき」と書かれているので、失効させるかどうかと、どこまでを必須にするかに選ぶ余地があります。

## 比べた案

- **案 A（いまの実装）**：拒否し、ストアが `revokeTokensByGrantId` を持つときだけ失効させる。CLI が生成するストアは持っているので、生成した OP では失効まで行う。ストアを自作する利用者は、失効を後回しにできる。
- **案 B**：拒否し、失効を必須にする。`revokeTokensByGrantId` をストアの必須のメソッドにする。漏れた認可コードで発行したトークンが残ることはなくなるが、ストアを自作する利用者の手間が増える。
- **案 C**：拒否だけをし、失効はしない。ストアは簡単になるが、SHOULD に従わない。

## 実装

提案（案 A）は、いまのコードの振る舞いです。この記録のために変えたコードはありません。

- `apps/hono/src/oidc-provider/endpoints/token/steps/validate-authorization-code-grant.ts` の `validateAuthorizationCodeGrant()` が、認可コードをストアから取得した直後に `validateAuthorizationCodeUnused()` を呼び、新しいトークンを発行する前に `consumeAuthorizationCode()` を呼びます。
- `packages/core/src/authorization-code-grant.ts` の `validateAuthorizationCodeUnused()` が、使用済みの認可コードに `invalid_grant` を投げます。投げる前に、リゾルバに `revokeTokensByGrantId` があれば、認可コードのグラント ID を渡して呼びます。無ければ、失効させずに投げます。
- 同じファイルの `consumeAuthorizationCode()` が、リゾルバの `revokeAuthorizationCode` を呼びます（`packages/core/src/authorization-code-grant.ts`）。
- `apps/hono/src/oidc-provider/resolvers.ts` のリゾルバが、`revokeAuthorizationCode` でレコードを消さずに使用済みにし、`revokeTokensByGrantId` で、そのグラントのアクセストークンとリフレッシュトークンを失効させます。
- Next.js は、同じステップを `apps/nextjs/src/app/_oidc-provider/endpoints/token/steps/validate-authorization-code-grant.ts` に持ちます。

## 確かめ方

- packages/core のテスト（先頭の `tests` 欄）で、失効を呼ぶこと、失効の後も `invalid_grant` で拒否すること、`revokeTokensByGrantId` がなくても拒否することを確かめています。
- OIDF Conformance Suite の `oidcc-codereuse` は、再利用された認可コードを `invalid_grant` で拒否し、先に返したアクセストークンも失効することを検査します。`oidcc-codereuse-30seconds` は、30 秒おいてから再利用したときを検査します。

## 合意

まだ合意していません。

## 経緯

- 台帳を始めた PR で、台帳より前から実装していた振る舞いを、提案中として載せた。失効のさせ方に選ぶ余地があるので、合意を待つ。合意すると `agreed.timing` は `after`（実装の後に合意）になる。
- 台帳をドキュメントのサイトから別のアプリ（`apps/ledger`）に切り出した PR #297 で、この記録を台帳のアプリへ移した。実装は変えていない。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
