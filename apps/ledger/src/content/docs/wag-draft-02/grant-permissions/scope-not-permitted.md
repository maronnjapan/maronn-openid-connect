---
title: "登録の方針が許可していない scope を求められたとき"
description: 登録の方針が許可していないスコープを求められたときに、許可している分だけを発行するか、invalid_scope で拒否するか。
status: implemented
assessment: needs-choice
specs:
  - WAG draft-02 §5.1
  - WAG draft-02 §7
focus: [permissions]
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02Scope › should grant the asserted scopes when the request names none'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02Scope › should narrow the asserted scopes to the requested ones'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02Scope › should reject a requested scope the assertion does not assert with invalid_scope for the platform'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02Scope › should reject a scope the policy does not permit with invalid_scope for the administrator'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02Scope › should return no scope when neither the assertion nor the request names one'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02Scope › should reject a requested scope when the assertion asserts none'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Permissions › should reject a scope the policy does not permit with invalid_scope'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Permissions › should reject an Agent whose claims map to no permission'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Permissions › should narrow the asserted scopes to the scope parameter'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Permissions › should reject a scope parameter the assertion does not assert with invalid_scope'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Access token › should issue an access token without a scope when neither the assertion nor the request names one'
agreed: { on: 2026-12-10, how: individual, where: chat, timing: before, chose: 案 A }
prs: [304]
---

## このページを読む目的

Agent が、登録の方針の許可していないスコープを求めたときに、OP が何をするかを決めたページです。
アサーションの `scope` クレームと、トークンリクエストの `scope` パラメータから、発行するスコープを決める順序も残します。

## 判断してほしいこと

このケースは、実装の前に「案 A」で合意しています。
残っている判断はありません。
読み返して、次の点が合意したときの理解と合っているかを確かめてください。

- 求められたスコープに、方針が許可していない値が一つでもあれば、`invalid_scope` で拒否する。一部だけを付けて発行しない。
- トークンリクエストの `scope` は、アサーションの `scope` の一部に絞るときに使え、アサーションにない値があれば `invalid_scope` で拒否する。

## いま見ているところ

図の「登録の方針で、リソースとスコープを決める」です。
[方針 3](../) の「スコープを決める」で示した `resolveWagDraft02Scope()` から出てきた検討です。
この関数は、アサーションの `scope` クレーム、リクエストの `scope` パラメータ、方針が許可したスコープの 3 つを受け取ります。
リソースの扱いは、[resource パラメータのないトークンリクエスト](../request-without-resource/) で扱います。

## したこと

発行する `scope` は、次の順に決めます。

1. アサーションの `scope` クレームが、Workload Identity Provider がこのリクエストに主張するスコープです。トークンリクエストの `scope` パラメータは、その一部に絞るときに使えます。`scope` パラメータに、アサーションの `scope` にない値があれば `invalid_scope` で拒否します。
2. 求められたスコープ（`scope` パラメータがあればその値、なければアサーションの `scope`）のすべてが、一致した登録の方針（`permissions`）がその Agent に許可したスコープに含まれることを確かめます。一つでも許可していない値があれば、`invalid_scope` で拒否します。一部だけを付けて発行することはしません。
3. アサーションにも リクエストにも `scope` がなければ、スコープのないアクセストークンを発行します。

## 根拠

実装しているのは、方針が許可していないスコープを求められたときの扱いです。
これを決めるには、仕様で 2 つのことを確かめる必要がありました。
求められたスコープの一部だけを発行してよいかと、許可していないスコープをどのエラーで拒否するかです。

**なぜこの条文を引くか**：アサーションの `scope` クレームを定める draft-02 §5.1 は、そのうちどれを発行するかも書いています。

> The Authorization Server
> decides under its own policy which of them to grant, and MAY grant
> a subset ([IDJAG], Section 4.4.1).
>
> — WAG draft-02 §5.1

**この条文から決まること**：どのスコープを発行するかは、認可サーバーが自分の方針で決めます。
求められたスコープの一部だけを発行することは MAY です。

**なぜこの条文を引くか**：次に、権限がないときのエラーを確かめます。
エラーレスポンスを定めるのは §7 です。

> An untrusted Workload Identity Provider or an invalid assertion yields
> invalid_grant ([RFC7523], Section 3.1); a missing permission yields
> invalid_scope or invalid_target ([RFC8707]) where a specific scope or
> resource is refused, otherwise invalid_grant.
>
> — WAG draft-02 §7

**この条文から決まること**：権限がないときのうち、特定のスコープを拒否するときのエラーは `invalid_scope` です。
文の前半は、信頼していない Workload Identity Provider のアサーションと、正しくないアサーションのエラーで、このケースには当たりません。
一部だけを発行するときは拒否しないので、この条文は当たりません。

引いた 2 つの条文を合わせて読むと、許可していないスコープを求められたときに、許可している分だけを発行することも、`invalid_scope` で拒否することも、仕様に沿います。
どちらを取るかに、選ぶ余地がありました。

## 比べた案

- **案 A（推奨）**：一つでも許可していないスコープがあれば、`invalid_scope` で拒否する。client_credentials グラントと同じ厳しさで、Agent は足りない権限をトークンリクエストの時点で知り、管理者が対処すべきことを `error_description` で受け取る。失うもの：許可している分だけで足りる Agent も、求めるスコープを直すまでトークンを得られない。
- **案 B**：許可している分だけを発行し、レスポンスの `scope` で知らせる（すべてが許可していない値のときだけ `invalid_scope`）。失うもの：Agent が足りない権限に気付くのが、リソースサーバーに拒否されたときになる。

## 確かめ方

experimental パッケージのテストと、apps/hono の `redeemPresentedWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

- 2026-12-10：会話で個別に「案 A」で合意した。選択肢から「A: invalid_scope で拒否」を選んだ。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、この記録を実装方針「登録の方針で、Agent に許可するリソースとスコープを決める」の下へ移した。このページを読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、比べた案、合意は変えていない。
- 同じ PR に、台帳で仕様の定めを原文で示すようにした PR #307 の main を取り込んだとき、§7 の引用を、文の途中で切らずに文の全体にした。振る舞い、比べた案、合意は変えていない。
