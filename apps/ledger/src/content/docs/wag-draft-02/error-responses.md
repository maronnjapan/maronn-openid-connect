---
title: "WAG のトークンリクエストが失敗したときの説明"
status: implemented
assessment: needs-choice
specs:
  - WAG draft-02 §7
  - WAG draft-02 §10
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › WagDraft02Error › should start the description of an administrator error with who must act'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › WagDraft02Error › should start the description of a platform error with who must act'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › WagDraft02Error › should always answer with 400'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Error responses › should put the link for the administrator in error_uri when it is configured'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Error responses › should put the link for the platform in error_uri when the assertion is invalid'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Error responses › should leave error_uri out by default'
  - 'apps/hono/src/oidc-provider/endpoints/token/pipeline.test.ts › tokenApp › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should answer invalid_grant in the OAuth error format to an assertion of an issuer that is not registered'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should answer invalid_grant in the OAuth error format to an assertion of an issuer that is not registered'
agreed: { on: 2026-12-10, how: individual, where: chat, timing: before, chose: 案 A }
---

## したこと

WAG のトークンリクエストが失敗したとき、`error_description` に、誰が対処すべきかを書きます。

- **認可サーバーの管理者**が対処すべきもの：アサーションに一致する登録がないとき（`invalid_grant`）、許可していないスコープ（`invalid_scope`）やリソース（`invalid_target`）を求められたとき。説明は `An administrator of the authorization server must act:` で始めます。
- **プラットフォーム**が対処すべきもの：アサーションが正しくないとき（`typ`、署名、`aud`、期限、必須のクレームなど。`invalid_grant`）と、リクエストの形が正しくないとき（`assertion` や `resource` がないなど）。説明は `The platform must act:` で始めます。

設定の `errorUris` に、管理者向けとプラットフォーム向けのリンクを入れておくと、対処すべき側のリンクを `error_uri` に入れます。既定では入れません。

一致する登録がないときと、署名を検証できないときとで説明が違うので、レスポンスから、この OP がどの発行者を信頼しているかが分かります。

## 根拠

> When a token request fails, the Authorization Server SHOULD indicate
> in error_description ([RFC6749], Section 5.2) who must act: an
> administrator of the Authorization Server, if the Workload Identity
> Provider is not trusted or the Agent holds no permission for the
> request; or the Platform, if the assertion is invalid.
>
> — WAG draft-02 §7

> When an action can be
> taken to resolve the issue, the Authorization Server SHOULD include a
> link in error_uri.
>
> — WAG draft-02 §7

> Error responses (Section 7) tell any presenter which Workload
> Identity Providers an Authorization Server trusts, and error_uri
> hands a link to an unauthenticated presenter.
>
> — WAG draft-02 §10

誰が対処すべきかを書くことは SHOULD です。§10 は、そうすると信頼している発行者が提示者に分かることを注意しています。ID-JAG の機能は、同じ理由で二つの失敗を一つの固定の文言にしています。どちらを取るかに選ぶ余地がありました。

## 比べた案

- **案 A（推奨）**：§7 のとおり、未登録の発行者（管理者が対処）と正しくないアサーション（プラットフォームが対処）を書き分け、設定したリンクを `error_uri` に入れる。Agent を動かす側が、どこに連絡すればよいかをレスポンスから知る。失うもの：レスポンスから、信頼している発行者が分かる（§10 が認めている性質）。
- **案 B**：ID-JAG と同じく、未登録の発行者と署名の不正を同じ固定の文言で返す。失うもの：§7 の SHOULD から外れ、失敗の原因が管理者の設定かプラットフォームのアサーションかを、Agent の側で切り分けられない。

## 確かめ方

experimental パッケージのテストと、apps/hono の `redeemWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じステップのファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

- 2026-12-10：会話で個別に「案 A」で合意した。選択肢から「A: 誰が対処するか書く」を選んだ。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
