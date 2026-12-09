---
title: "アクセストークンで Agent を表す値"
status: implemented
assessment: needs-choice
specs:
  - WAG draft-02 §4
  - WAG draft-02 §6.1
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › wagDraft02AgentSubject › should join the registration id and the sub with a colon'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › wagDraft02AgentSubject › should tell apart the same sub of two registrations'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should reject an id used more than once'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should reject an id that holds a colon'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Access token › should issue a bearer access token for an Agent seen for the first time and store its record'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Access token › should name the same sub of two registrations as two Agents'
agreed: { on: 2026-12-10, how: individual, where: chat, timing: before, chose: 案 A }
---

## したこと

WAG で発行するアクセストークンの `sub` と `client_id` は、どちらも `<登録の id>:<アサーションの sub>` にします。登録の `id` は、管理者が Workload Identity Provider の登録ごとに付ける名前で、英数字と `.`、`_`、`-` だけを使い、登録の間で重複させません（`:` を含められないので、最初の `:` で必ず二つに分けられます）。

アクセストークンのレコード（イントロスペクションと失効が読むもの）の `sub` と `clientId` も同じ値です。別の登録の Agent が同じ `sub` を持っていても、トークンとレコードの上では別の値になります。

アサーションの `sub` は、大文字と小文字を区別する文字列として、そのまま使います。

## 根拠

> An Authorization Server MUST associate records
> for an Agent with its Workload Identity Provider and sub value, never
> on its sub value alone.
>
> — WAG draft-02 §4

> MUST interpret sub and jti only within
> the scope of the matched registration.
>
> — WAG draft-02 §6.1

Agent のレコードを `sub` だけに結び付けてはならないことは決まっています。発行するアクセストークンの `sub` と `client_id` にどんな値を入れるかは、仕様が書いていません。そこに選ぶ余地がありました。

## 比べた案

- **案 A（推奨）**：`sub` と `client_id` を `<登録の id>:<アサーションの sub>` にする。文字列を一つ繋ぐだけで、トークンもレコードも、Workload Identity Provider と `sub` の組に結び付く。`sub` だけを見るリソースサーバーやイントロスペクションでも、別の Workload Identity Provider の Agent と区別できる。失うもの：リソースサーバーが見る `sub` が、プラットフォームの Agent Identifier そのものではなくなる。
- **案 B**：`sub` はアサーションの `sub` のままにし、登録は別のクレームとレコードの項目で示す。失うもの：クレームとレコードの型を足す実装が要り、`sub` だけを見る利用者では、別の Workload Identity Provider の同じ `sub` と衝突する。

## 確かめ方

apps/hono の `redeemWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じステップのファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

- 2026-12-10：会話で個別に「案 A」で合意した。これも仕様に書いていないと思うので、衝突はあまり気にせず、実装の単純さを基準に考えてほしい。仕様に書いているなら、それに合わせてほしい。（Claude は、§4 が Workload Identity Provider と sub の組でレコードを結び付けることを求めているので、それを満たす最も単純な形の案 A と受け取った。）

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
