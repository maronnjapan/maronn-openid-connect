---
title: "登録の方針が許可していない scope を求められたとき"
status: implemented
assessment: needs-choice
specs:
  - WAG draft-02 §5.1
  - WAG draft-02 §7
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02Scope › should grant the asserted scopes when the request names none'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02Scope › should narrow the asserted scopes to the requested ones'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02Scope › should reject a requested scope the assertion does not assert with invalid_scope for the platform'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02Scope › should reject a scope the policy does not permit with invalid_scope for the administrator'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02Scope › should return no scope when neither the assertion nor the request names one'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02Scope › should reject a requested scope when the assertion asserts none'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Permissions › should reject a scope the policy does not permit with invalid_scope'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Permissions › should reject an Agent whose claims map to no permission'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Permissions › should narrow the asserted scopes to the scope parameter'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Permissions › should reject a scope parameter the assertion does not assert with invalid_scope'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Access token › should issue an access token without a scope when neither the assertion nor the request names one'
agreed: { on: 2026-12-10, how: individual, where: chat, timing: before, chose: 案 A }
---

## したこと

発行する `scope` は、次の順に決めます。

1. アサーションの `scope` クレームが、Workload Identity Provider がこのリクエストに主張するスコープです。トークンリクエストの `scope` パラメータは、その一部に絞るときに使えます。`scope` パラメータに、アサーションの `scope` にない値があれば `invalid_scope` で拒否します。
2. 求められたスコープ（`scope` パラメータがあればその値、なければアサーションの `scope`）のすべてが、一致した登録の方針（`permissions`）がその Agent に許可したスコープに含まれることを確かめます。一つでも許可していない値があれば、`invalid_scope` で拒否します。一部だけを付けて発行することはしません。
3. アサーションにも リクエストにも `scope` がなければ、スコープのないアクセストークンを発行します。

## 根拠

> The Authorization Server
> decides under its own policy which of them to grant, and MAY grant
> a subset ([IDJAG], Section 4.4.1).
>
> — WAG draft-02 §5.1

> a missing permission yields
> invalid_scope or invalid_target ([RFC8707]) where a specific scope or
> resource is refused, otherwise invalid_grant.
>
> — WAG draft-02 §7

許可していないスコープを求められたときに、許可している分だけを発行するか（MAY）、`invalid_scope` で拒否するかは、仕様がどちらも認めています。そこに選ぶ余地がありました。

## 比べた案

- **案 A（推奨）**：一つでも許可していないスコープがあれば、`invalid_scope` で拒否する。client_credentials グラントと同じ厳しさで、Agent は足りない権限をトークンリクエストの時点で知り、管理者が対処すべきことを `error_description` で受け取る。失うもの：許可している分だけで足りる Agent も、求めるスコープを直すまでトークンを得られない。
- **案 B**：許可している分だけを発行し、レスポンスの `scope` で知らせる（すべてが許可していない値のときだけ `invalid_scope`）。失うもの：Agent が足りない権限に気付くのが、リソースサーバーに拒否されたときになる。

## 確かめ方

experimental パッケージのテストと、apps/hono の `redeemWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じステップのファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

- 2026-12-10：会話で個別に「案 A」で合意した。選択肢から「A: invalid_scope で拒否」を選んだ。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
