---
title: "WAG で発行するアクセストークンの有効期間"
description: WAG で発行するアクセストークンの有効期間を、設定の値とアサーションの残りの有効期間からどう決めるか。
status: implemented
assessment: needs-choice
specs:
  - WAG draft-02 §5
focus: [issue]
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02ExpiresIn › should use the configured lifetime when the assertion stays acceptable for longer'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02ExpiresIn › should end the access token when the assertion stops being acceptable'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02ExpiresIn › should never return less than one second'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Access token › should issue a bearer access token for an Agent seen for the first time and store its record'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Access token › should use the configured lifetime when the assertion stays acceptable for longer'
agreed: { on: 2026-12-10, how: individual, where: chat, timing: before, chose: 案 A }
prs: [304]
---

## このページを読む目的

WAG で発行するアクセストークンが、いつまで有効かを決めたページです。
アクセストークンを、それを得るのに使ったアサーションより長く使えるようにしない形を残します。

## 判断してほしいこと

このケースは、実装の前に「案 A」で合意しています。
残っている判断はありません。
読み返して、次の点が合意したときの理解と合っているかを確かめてください。

- アクセストークンの有効期間（`expires_in`）は、設定の `accessTokenExpiresIn` と、アサーションの残りの有効期間のうち、短いほうにする。
- アサーションの残りの有効期間は、`exp` に時刻のずれの許容（60 秒）を足した時刻までの秒数にする。

## いま見ているところ

図の「Agent のアクセストークンを発行する」です。
[方針 4](../) の「Agent を表す値と有効期間を決める」で示した `resolveWagDraft02ExpiresIn()` から出てきた検討です。
この関数は、設定の有効期間と、アサーションの `exp` を受け取ります。
Agent を表す値は、[アクセストークンで Agent を表す値](../agent-subject/) で扱います。

## したこと

WAG で発行するアクセストークンの有効期間（`expires_in`）は、設定の `accessTokenExpiresIn` と、アサーションの残りの有効期間のうち、短いほうにします。アサーションの残りの有効期間は、`exp` に時刻のずれの許容（60 秒）を足した時刻までの秒数です。アクセストークンが、アサーションを受け付けられる時刻より後まで有効であることはありません。

## 根拠

実装しているのは、WAG で発行するアクセストークンの有効期間です。
これを決めるには、仕様で、アクセストークンの有効期間とアサーションの有効期間の関係が決まっているかを確かめる必要がありました。

**なぜこの条文を引くか**：WAG のトークンリクエストを定める draft-02 §5 は、発行するトークンの寿命についても書いています。

> The Authorization Server MUST NOT
> issue refresh tokens for this grant and SHOULD NOT issue access
> tokens that outlive the assertion by a significant period ([RFC7521],
> Section 4.1).
>
> — WAG draft-02 §5

**この条文から決まること**：アクセストークンを、アサーションより大きく長生きさせないことは SHOULD NOT です。
「大きく」がどれだけの幅かと、どう短くするかは、書かれていません。

引いた条文からは、アクセストークンの寿命をアサーションに合わせる向きだけが決まり、どう決めるかに、選ぶ余地が残りました。

## 比べた案

- **案 A（推奨）**：設定の有効期間と、アサーションの残りの有効期間の短いほうにする。アクセストークンはアサーションより長生きしない。失うもの：短命のアサーション（例は 300 秒）からは短命のトークンしか得られず、Agent はそのたびに新しいアサーションを取り直す。
- **案 B**：設定の有効期間をそのまま使う（ID-JAG の引き換えと同じ）。失うもの：既定の 3600 秒のままでは、300 秒のアサーションより 55 分長く有効なトークンができ、SHOULD NOT から外れる。

## 確かめ方

experimental パッケージのテストと、apps/hono の `redeemPresentedWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

- 2026-12-10：会話で個別に「案 A」で合意した。選択肢から「A: 早いほうに合わせる」を選んだ。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、この記録を実装方針「Agent のアクセストークンを発行する」の下へ移した。このページを読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、比べた案、合意は変えていない。
