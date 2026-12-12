---
title: "resource パラメータのないトークンリクエスト"
description: resource パラメータのない WAG のトークンリクエストを invalid_target で拒否するかと、発行するアクセストークンの aud をどのリソースにするか。
status: implemented
assessment: needs-choice
specs:
  - WAG draft-02 §5
focus: [permissions]
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02Resource › should return a requested resource the policy permits'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02Resource › should reject a request without a resource with invalid_target for the platform'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02Resource › should reject a resource the policy does not permit with invalid_target for the administrator'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Permissions › should reject a request without a resource with invalid_target'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Permissions › should reject a resource the policy does not permit with invalid_target'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should answer invalid_target to a request without a resource'
agreed: { on: 2026-12-10, how: individual, where: chat, timing: before, chose: 案 A }
prs: [304]
---

## このページを読む目的

WAG のトークンリクエストの `resource` パラメータ（RFC 8707）を、どう扱うかを決めたページです。
`resource` がないリクエストを受け付けるかと、発行するアクセストークンをどのリソースサーバーに宛てるかを残します。

## 判断してほしいこと

このケースは、実装の前に「案 A」で合意しています。
残っている判断はありません。
読み返して、次の点が合意したときの理解と合っているかを確かめてください。

- `resource` のないリクエストは、`invalid_target` で拒否する。
- `resource` が、方針の許可したリソースでなければ、`invalid_target` で拒否する。
- 発行するアクセストークンの `aud` は、求められたリソースだけにし、UserInfo エンドポイントは入れない。

## いま見ているところ

図の「登録の方針で、リソースとスコープを決める」です。
[方針 3](../) の「リソースを決める」で示した `resolveWagDraft02Resource()` から出てきた検討です。
この関数が返したリソースを、[方針 4](../../issue-access-token/) が、アクセストークンの `aud` にします。
スコープの扱いは、[登録の方針が許可していない scope を求められたとき](../scope-not-permitted/) で扱います。

## したこと

WAG のトークンリクエストには `resource` パラメータ（RFC 8707）を求めます。`resource` がないリクエストは、`invalid_target` で拒否します。

`resource` があるときは、一致した登録の方針（`permissions`）がその Agent に許可したリソースの一つであることを確かめ、許可していないリソースは `invalid_target` で拒否します。発行するアクセストークンの `aud` は、そのリソースだけにします。ほかのグラントと違い、UserInfo エンドポイントは `aud` に入れません。

## 根拠

実装しているのは、トークンリクエストの `resource` パラメータの扱いと、発行するアクセストークンの `aud` です。
これを決めるには、仕様で 2 つのことを確かめる必要がありました。
`resource` があるときに `aud` をどうするかと、`resource` がないリクエストを拒否してよいかです。

**なぜこの条文を引くか**：WAG のトークンリクエストを定める draft-02 §5 は、`resource` の扱いを一つの文に書いています。

> The resource parameter [RFC8707] is
> RECOMMENDED; an Authorization Server SHOULD restrict the audience of
> the access token it issues to that resource and MAY refuse a request
> that lacks it with invalid_target ([RFC8707], Section 2).
>
> — WAG draft-02 §5

**この条文から決まること**：`resource` は、送ることが推奨される（RECOMMENDED）パラメータです。
`resource` があるときは、アクセストークンの `aud` をそのリソースに絞ることが SHOULD で、従う形は一つです。
`resource` がないリクエストを `invalid_target` で拒否することは MAY で、拒否しても、拒否せずに発行しても仕様に沿います。

引いた条文を合わせて読むと、`aud` の絞り方には選ぶ余地がなく、`resource` がないリクエストを拒否するかに、選ぶ余地が残りました。

## 比べた案

- **案 A（推奨）**：`resource` のないリクエストを `invalid_target` で拒否する。発行するアクセストークンは、必ず一つのリソースだけを `aud` に持つ。失うもの：`resource` を送らない Agent は、トークンを得られない。
- **案 B**：拒否せず、`aud` が issuer のアクセストークンを発行する（client_credentials グラントの既定と同じ）。失うもの：どのリソースサーバーにも宛てていないトークンができ、`aud` を確かめないリソースサーバーで使えてしまう。

## 確かめ方

experimental パッケージのテストと、apps/hono の `redeemPresentedWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

- 2026-12-10：会話で個別に「案 A」で合意した。選択肢から「A: invalid_target で拒否」を選んだ。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、この記録を実装方針「登録の方針で、Agent に許可するリソースとスコープを決める」の下へ移した。このページを読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、比べた案、合意は変えていない。
