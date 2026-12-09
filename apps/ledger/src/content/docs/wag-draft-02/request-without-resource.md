---
title: "resource パラメータのないトークンリクエスト"
status: implemented
assessment: needs-choice
specs:
  - WAG draft-02 §5
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02Resource › should return a requested resource the policy permits'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02Resource › should reject a request without a resource with invalid_target for the platform'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02Resource › should reject a resource the policy does not permit with invalid_target for the administrator'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Permissions › should reject a request without a resource with invalid_target'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Permissions › should reject a resource the policy does not permit with invalid_target'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should answer invalid_target to a request without a resource'
agreed: { on: 2026-12-10, how: individual, where: chat, timing: before, chose: 案 A }
---

## したこと

WAG のトークンリクエストには `resource` パラメータ（RFC 8707）を求めます。`resource` がないリクエストは、`invalid_target` で拒否します。

`resource` があるときは、一致した登録の方針（`permissions`）がその Agent に許可したリソースの一つであることを確かめ、許可していないリソースは `invalid_target` で拒否します。発行するアクセストークンの `aud` は、そのリソースだけにします。ほかのグラントと違い、UserInfo エンドポイントは `aud` に入れません。

## 根拠

> The resource parameter [RFC8707] is
> RECOMMENDED; an Authorization Server SHOULD restrict the audience of
> the access token it issues to that resource and MAY refuse a request
> that lacks it with invalid_target ([RFC8707], Section 2).
>
> — WAG draft-02 §5

`resource` があるときに `aud` をそのリソースに絞ることは SHOULD で、従う形は一つです。`resource` がないリクエストを拒否するかは MAY で、そこに選ぶ余地がありました。

## 比べた案

- **案 A（推奨）**：`resource` のないリクエストを `invalid_target` で拒否する。発行するアクセストークンは、必ず一つのリソースだけを `aud` に持つ。失うもの：`resource` を送らない Agent は、トークンを得られない。
- **案 B**：拒否せず、`aud` が issuer のアクセストークンを発行する（client_credentials グラントの既定と同じ）。失うもの：どのリソースサーバーにも宛てていないトークンができ、`aud` を確かめないリソースサーバーで使えてしまう。

## 確かめ方

experimental パッケージのテストと、apps/hono の `redeemWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じステップのファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

- 2026-12-10：会話で個別に「案 A」で合意した。選択肢から「A: invalid_target で拒否」を選んだ。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
