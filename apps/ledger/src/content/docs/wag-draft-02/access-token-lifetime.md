---
title: "WAG で発行するアクセストークンの有効期間"
status: implemented
assessment: needs-choice
specs:
  - WAG draft-02 §5
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02ExpiresIn › should use the configured lifetime when the assertion stays acceptable for longer'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02ExpiresIn › should end the access token when the assertion stops being acceptable'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › resolveWagDraft02ExpiresIn › should never return less than one second'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Access token › should issue a bearer access token for an Agent seen for the first time and store its record'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Access token › should use the configured lifetime when the assertion stays acceptable for longer'
agreed: { on: 2026-12-10, how: individual, where: chat, timing: before, chose: 案 A }
---

## したこと

WAG で発行するアクセストークンの有効期間（`expires_in`）は、設定の `accessTokenExpiresIn` と、アサーションの残りの有効期間のうち、短いほうにします。アサーションの残りの有効期間は、`exp` に時刻のずれの許容（60 秒）を足した時刻までの秒数です。アクセストークンが、アサーションを受け付けられる時刻より後まで有効であることはありません。

## 根拠

> The Authorization Server MUST NOT
> issue refresh tokens for this grant and SHOULD NOT issue access
> tokens that outlive the assertion by a significant period ([RFC7521],
> Section 4.1).
>
> — WAG draft-02 §5

アクセストークンをアサーションより大きく長生きさせないことは SHOULD NOT で、「大きく」の幅と、どう短くするかは仕様が書いていません。そこに選ぶ余地がありました。

## 比べた案

- **案 A（推奨）**：設定の有効期間と、アサーションの残りの有効期間の短いほうにする。アクセストークンはアサーションより長生きしない。失うもの：短命のアサーション（例は 300 秒）からは短命のトークンしか得られず、Agent はそのたびに新しいアサーションを取り直す。
- **案 B**：設定の有効期間をそのまま使う（ID-JAG の引き換えと同じ）。失うもの：既定の 3600 秒のままでは、300 秒のアサーションより 55 分長く有効なトークンができ、SHOULD NOT から外れる。

## 確かめ方

experimental パッケージのテストと、apps/hono の `redeemWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じステップのファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

- 2026-12-10：会話で個別に「案 A」で合意した。選択肢から「A: 早いほうに合わせる」を選んだ。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
