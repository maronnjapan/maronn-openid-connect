---
title: 認可コードが 2 回使われたとき
description: 使用済みの認可コードでトークンリクエストが届いたときに、OP が何をするか。
status: proposed
assessment: needs-choice
specs:
  - RFC 6749 §4.1.2
focus: [revoke, reject]
tests:
  - 'packages/core/src/token-request.test.ts › validateAuthorizationCodeUnused › Code reuse: token revocation (OP-OAuth-2nd-Revokes) › should call revokeTokensByGrantId with the grantId of the reused code'
  - 'packages/core/src/token-request.test.ts › validateAuthorizationCodeUnused › Code reuse: token revocation (OP-OAuth-2nd-Revokes) › should still throw invalid_grant after revoking tokens'
  - 'packages/core/src/token-request.test.ts › validateAuthorizationCodeUnused › Code reuse: token revocation (OP-OAuth-2nd-Revokes) › should still reject a reused code when the resolver does not implement revokeTokensByGrantId'
conformance:
  - oidcc-codereuse
  - oidcc-codereuse-30seconds
---

## このページを読む目的

使用済みの認可コードが届いたときに、発行済みのトークンの失効をどこまで必須にするかを決めるためのページです。
拒否することは仕様が決めていますが、失効には選ぶ余地があります。
3 つの案を比べたので、どれにするかを選んでください。

## 判断してほしいこと

- 「比べた案」の案 A、案 B、案 C のどれにするか。
- 案に無い形がよければ、その形。

このケースは、まだ合意していません。
いまの実装は案 A にあたり、台帳より前からあります。
合意するまでは、いまの実装を変えません。

## いま見ているところ

「使用済みか」の分かれ道で「はい」に進んだ後の 2 つの箱です。
「拒否する」は必ず行います。
「失効させる」は、ストアが対応しているときだけ行います。
この「対応しているときだけ」が、[方針 2](../) のコードの `if (authCodeResolver.revokeTokensByGrantId)` で、このケースが選ぶところです。

## したこと

まだ合意していません。
いまの実装を、次の提案（比べた案の案 A）として載せています。

トークンリクエストを `invalid_grant` で拒否します。
ストアが `revokeTokensByGrantId` を実装していれば、拒否する前に、その認可コードと同じグラント ID で発行したアクセストークンとリフレッシュトークンを失効させます。
実装していなければ、拒否だけをします。

使用済みを見分けるために、ストアは使った認可コードを消さずに「使用済み」として残します（`revokeAuthorizationCode`）。
その実装は、[方針 1](../../keep-used-codes/) で示しました。

## 根拠

実装しているのは、使用済みの認可コードが届いたときの拒否と、発行済みのトークンの失効です。
これを決めるには、仕様が、拒否と失効のそれぞれをどの強さで求めているかを確かめる必要がありました。
強さが MUST なら選ぶ余地はなく、SHOULD や MAY なら、どこまで行うかを選ぶことになるからです。

**なぜこの条文を引くか**：認可コードが 2 回使われたときの扱いは、認可コードそのものを定める RFC 6749 §4.1.2 に、1 つの文で書かれています。
拒否と失効の両方が、この文にあります。

> If an authorization code is used more than once, the authorization
> server MUST deny the request and SHOULD revoke (when possible) all
> tokens previously issued based on that authorization code.
>
> — RFC 6749 §4.1.2

**この条文から決まること**：拒否は MUST なので、選ぶ余地がありません。
失効は SHOULD で、「可能なとき」（when possible）と書かれています。
そのため、失効させるかどうかと、どこまでを必須にするかに、選ぶ余地があります。
いまの実装は、ストアが失効のメソッドを持つときに失効させます。

## 比べた案

- **案 A（いまの実装）**：拒否し、ストアが `revokeTokensByGrantId` を持つときだけ失効させる。CLI が生成するストアは持っているので、生成した OP では失効まで行う。ストアを自作する利用者は、失効を後回しにできる。
- **案 B**：拒否し、失効を必須にする。`revokeTokensByGrantId` をストアの必須のメソッドにする。漏れた認可コードで発行したトークンが残ることはなくなるが、ストアを自作する利用者の手間が増える。
- **案 C**：拒否だけをし、失効はしない。ストアは簡単になるが、SHOULD に従わない。

## 確かめ方

- packages/core のテスト（先頭の `tests` 欄）で、失効を呼ぶこと、失効の後も `invalid_grant` で拒否すること、`revokeTokensByGrantId` がなくても拒否することを確かめています。
- OIDF Conformance Suite の `oidcc-codereuse` は、再利用された認可コードを `invalid_grant` で拒否し、先に返したアクセストークンも失効することを検査します。`oidcc-codereuse-30seconds` は、30 秒おいてから再利用したときを検査します。

## 合意

まだ合意していません。

## 経緯

- 台帳を始めた PR で、台帳より前から実装していた振る舞いを、提案中として載せた。失効のさせ方に選ぶ余地があるので、合意を待つ。合意すると `agreed.timing` は `after`（実装の後に合意）になる。
- 台帳をドキュメントのサイトから別のアプリ（`apps/ledger`）に切り出した PR #297 で、この記録を台帳のアプリへ移した。実装は変えていない。
- 台帳を対応、実装方針、ケースの三段にした PR #306 で、この記録を実装方針「使用済みの認可コードは、トークンを失効させてから拒否する」の下へ移し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、比べた案は変えていない。
