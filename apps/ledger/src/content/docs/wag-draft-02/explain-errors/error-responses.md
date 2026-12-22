---
title: "WAG のトークンリクエストが失敗したときの説明"
description: WAG のトークンリクエストが失敗したときに、error_description に誰が対処すべきかを書き分け、設定したリンクを error_uri に入れるか。
status: implemented
assessment: needs-choice
specs:
  - WAG draft-02 §7
  - WAG draft-02 §10
focus: [error]
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › WagDraft02Error › should start the description of an administrator error with who must act'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › WagDraft02Error › should start the description of a platform error with who must act'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › WagDraft02Error › should always answer with 400'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Error responses › should put the link for the administrator in error_uri when it is configured'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Error responses › should put the link for the platform in error_uri when the assertion is invalid'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Error responses › should leave error_uri out by default'
  - 'apps/hono/src/oidc-provider/endpoints/token/pipeline.test.ts › tokenRoute › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should answer invalid_grant in the OAuth error format to an assertion of an issuer that is not registered'
  - 'apps/nextjs/src/app/token/route.test.ts › POST /token › jwt-bearer grant of a Workload Authorization Grant (wag-draft-02) › should answer invalid_grant in the OAuth error format to an assertion of an issuer that is not registered'
agreed: { on: 2026-12-10, how: individual, where: chat, timing: before, chose: 案 A }
prs: [304]
---

## このページを読む目的

WAG のトークンリクエストが失敗したときに、エラーレスポンスで何を伝えるかを決めたページです。
誰が対処すべきかを書き分けることと、そうするとレスポンスから分かってしまうことを、両方残します。

## 判断してほしいこと

このケースは、実装の前に「案 A」で合意しています。
残っている判断はありません。
読み返して、次の点が合意したときの理解と合っているかを確かめてください。

- `error_description` を、認可サーバーの管理者が対処すべきときは `An administrator of the authorization server must act:` で、プラットフォームが対処すべきときは `The platform must act:` で始める。
- 設定の `errorUris` に対処すべき側のリンクがあれば、`error_uri` に入れる。既定では入れない。
- 書き分けるので、レスポンスから、この OP がどの発行者を信頼しているかが分かる。

## いま見ているところ

図の「400 のエラーを返す」です。
[方針 5](../) の 2 つの手順、エラーの型 `WagDraft02Error` が対処すべき側を持つことと、引き換えの関数がそれを OAuth のエラーレスポンスにすることから出てきた検討です。
どの失敗をどちらの側にするかは、エラーを投げる検証の関数が決めます。

## したこと

WAG のトークンリクエストが失敗したとき、`error_description` に、誰が対処すべきかを書きます。

- **認可サーバーの管理者**が対処すべきもの：アサーションに一致する登録がないとき（`invalid_grant`）、許可していないスコープ（`invalid_scope`）やリソース（`invalid_target`）を求められたとき。説明は `An administrator of the authorization server must act:` で始めます。
- **プラットフォーム**が対処すべきもの：アサーションが正しくないとき（`typ`、署名、`aud`、期限、必須のクレームなど。`invalid_grant`）と、リクエストの形が正しくないとき（`assertion` や `resource` がないなど）。説明は `The platform must act:` で始めます。

設定の `errorUris` に、管理者向けとプラットフォーム向けのリンクを入れておくと、対処すべき側のリンクを `error_uri` に入れます。既定では入れません。

一致する登録がないときと、署名を検証できないときとで説明が違うので、レスポンスから、この OP がどの発行者を信頼しているかが分かります。

## 根拠

実装しているのは、WAG のトークンリクエストが失敗したときに、エラーレスポンスで何を伝えるかです。
これを決めるには、仕様で 3 つのことを確かめる必要がありました。
`error_description` に何を書くか、`error_uri` を入れるか、書き分けると何が分かってしまうかです。

**なぜこの条文を引くか**：エラーレスポンスを定めるのは、draft-02 §7 です。
まず、`error_description` に書くことを確かめます。

> When a token request fails, the Authorization Server SHOULD indicate
> in error_description ([RFC6749], Section 5.2) who must act: an
> administrator of the Authorization Server, if the Workload Identity
> Provider is not trusted or the Agent holds no permission for the
> request; or the Platform, if the assertion is invalid.
>
> — WAG draft-02 §7

**この条文から決まること**：誰が対処すべきか（認可サーバーの管理者か、プラットフォームか）を `error_description` で示すことは SHOULD です。
どちらに当たるかの分け方も、ここに書かれています。

**なぜこの条文を引くか**：同じ §7 は、対処のためのリンクについても書いています。

> When an action can be
> taken to resolve the issue, the Authorization Server SHOULD include a
> link in error_uri.
>
> — WAG draft-02 §7

**この条文から決まること**：対処できるときに `error_uri` にリンクを入れることも、SHOULD です。
どのリンクを入れるかは、書かれていません。

**なぜこの条文を引くか**：一方、セキュリティの考慮を書いた §10 は、エラーレスポンスが伝えてしまうことを注意しています。

> Error responses (Section 7) tell any presenter which Workload
> Identity Providers an Authorization Server trusts, and error_uri
> hands a link to an unauthenticated presenter.
>
> — WAG draft-02 §10

**この条文から決まること**：§7 のとおりに書き分けると、どの Workload Identity Provider を信頼しているかが、どの提示者にも分かります。
`error_uri` のリンクも、認証していない提示者に渡ります。
§10 は、これを禁じてはおらず、性質として注意しています。

引いた条文を合わせて読むと、書き分けることは SHOULD ですが、§10 が注意する性質を避けるために書き分けない形も、SHOULD から外れることを受け入れれば取れます。
ID-JAG の機能は、同じ理由で二つの失敗を一つの固定の文言にしています。
どちらを取るかに、選ぶ余地がありました。

## 比べた案

- **案 A（推奨）**：§7 のとおり、未登録の発行者（管理者が対処）と正しくないアサーション（プラットフォームが対処）を書き分け、設定したリンクを `error_uri` に入れる。Agent を動かす側が、どこに連絡すればよいかをレスポンスから知る。失うもの：レスポンスから、信頼している発行者が分かる（§10 が認めている性質）。
- **案 B**：ID-JAG と同じく、未登録の発行者と署名の不正を同じ固定の文言で返す。失うもの：§7 の SHOULD から外れ、失敗の原因が管理者の設定かプラットフォームのアサーションかを、Agent の側で切り分けられない。

## 確かめ方

experimental パッケージのテストと、apps/hono の `redeemPresentedWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

- 2026-12-10：会話で個別に「案 A」で合意した。選択肢から「A: 誰が対処するか書く」を選んだ。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、この記録を実装方針「失敗の説明に、誰が対処すべきかを書く」の下へ移した。このページを読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、比べた案、合意は変えていない。
